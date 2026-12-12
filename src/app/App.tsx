// Hoodtap shell. Floor A: three recorded presets and the garage. Opening a car makes 0 model calls and
// 0 NHTSA calls; the program replays from the bundled recording through the live rhythm (R13, R18).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { buildIndex, complaintsByComponent, recallRows } from "../domain/evidence";
import { newRecallsSince } from "../domain/nhtsa";
import { stripFences } from "../domain/stream";
import { library } from "../ui/library";
import { EvidenceContext, type HostState } from "../ui/library/context";
import { replay } from "./batcher";
import { GARAGE_CAP, candidateLabel, entryId, loadGarage, removeFromGarage, saveToGarage, type GarageEntry } from "./garage";
import { PIPELINE_VERSION } from "./pipeline";
import { PRESETS, type PresetFile, type PresetMeta } from "./presets";

type View = { kind: "home"; focus?: "garage" } | { kind: "car"; meta: PresetMeta; restore?: GarageEntry };
const store: Storage | null = (() => { try { return window.localStorage; } catch { return null; } })();
const noStore = { getItem: () => null, setItem: () => { throw new Error("storage unavailable"); } };
const storage = () => store ?? noStore;

/** Live model calls this session. Floor A has no live path, so it stays 0 (shown in the footer). */
let modelCalls = 0;
export const countModelCall = () => ++modelCalls;

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export function App() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [garage, setGarage] = useState<GarageEntry[]>(() => loadGarage(storage()));
  const home = useCallback((focus?: "garage") => { setView({ kind: "home", focus }); setGarage(loadGarage(storage())); }, []);
  return (
    <div className="hx">
      {view.kind === "home" ? (
        <Home garage={garage} focus={view.focus} open={(meta, restore) => setView({ kind: "car", meta, restore })} remove={(id) => setGarage(removeFromGarage(storage(), id))} />
      ) : (
        <CarView key={`${view.meta.slug}:${view.restore?.id ?? ""}`} meta={view.meta} restore={view.restore} home={home} garage={garage} setGarage={setGarage} />
      )}
      <footer className="hx-foot" data-testid="footer">
        <span data-testid="model-calls">Model calls this session: {modelCalls}</span>
        <span>0 LLM calls on clicks · Reactive OpenUI program verified against NHTSA complaints and recalls</span>
      </footer>
    </div>
  );
}

function Home({ garage, focus, open, remove }: { garage: GarageEntry[]; focus?: "garage"; open: (m: PresetMeta, r?: GarageEntry) => void; remove: (id: string) => void }) {
  const garageRef = useRef<HTMLElement>(null);
  useEffect(() => { if (focus === "garage") garageRef.current?.scrollIntoView?.(); }, [focus]);
  return (
    <main className="hx-home" data-testid="home">
      <header className="hx-hero">
        <p className="hx-logo">Hoodtap</p>
        <h1>Walk around a used car with what owners told NHTSA</h1>
        <p className="hx-lede">A thermal map of where this model-year breaks, a checklist for the seller's lot, and the recalls to ask about. Every number links to a real NHTSA owner complaint or recall.</p>
      </header>
      <section aria-labelledby="pick">
        <h2 id="pick">Pick a car</h2>
        <ul className="hx-presets">
          {PRESETS.map((p) => (
            <li key={p.slug}>
              <button type="button" className="hx-card" data-preset={p.slug} onClick={() => open(p)}>
                <div className="hx-card-main">
                  <b>{p.label}</b>
                  <span className="hx-card-meta">{p.complaints.toLocaleString("en-US")} complaints · {p.recalls} recalls</span>
                </div>
                <span className="hx-card-kind">{p.kind}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section id="garage" ref={garageRef} aria-labelledby="garage-h">
        <h2 id="garage-h">Saved cars <span className="hx-muted">{garage.length}/{GARAGE_CAP}</span></h2>
        {garage.length === 0 ? (
          <p className="hx-muted" data-testid="garage-empty">No saved cars yet. Open a car, mark your checks, then tap Save.</p>
        ) : (
          <GarageList garage={garage} open={open} remove={remove} />
        )}
      </section>
    </main>
  );
}

function GarageList({ garage, open, remove }: { garage: GarageEntry[]; open?: (m: PresetMeta, r?: GarageEntry) => void; remove: (id: string) => void }) {
  return (
    <ul className="hx-garage" data-testid="garage">
      {garage.map((e) => {
        const meta = PRESETS.find((p) => p.slug === e.presetSlug);
        const marks = Object.entries(e.state).filter(([k, v]) => /^\$s\d+$/.test(k) && (v === "pass" || v === "fail")).length;
        return (
          <li key={e.id} data-entry={e.label}>
            <div>
              <b>{e.label}</b>
              <span className="hx-muted">{marks} checks marked · saved {fmtDate(e.savedAt)}</span>
            </div>
            {open && meta && <button type="button" data-open={e.label} onClick={() => open(meta, e)}>Open</button>}
            <button type="button" className="hx-quiet" data-delete={e.label} onClick={() => remove(e.id)} aria-label={`Delete ${e.label}`}>Delete</button>
          </li>
        );
      })}
    </ul>
  );
}

type Load = { state: "loading" } | { state: "error"; reason: string } | { state: "ready"; file: PresetFile };

function CarView({ meta, restore, home, garage, setGarage }: { meta: PresetMeta; restore?: GarageEntry; home: (f?: "garage") => void; garage: GarageEntry[]; setGarage: (g: GarageEntry[]) => void }) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [text, setText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(true);
  const [renderFailed, setRenderFailed] = useState(false);
  const [newRecalls, setNewRecalls] = useState<string[]>([]);
  const stale = !!restore && restore.pipeline !== PIPELINE_VERSION;
  const [cuts, setCuts] = useState<Record<string, number>>(() => (restore && !stale ? restore.cuts : {}));
  const [dismissedRecalls, setDismissedRecalls] = useState<Record<string, boolean>>({});
  const [inspectOpen, setInspectOpen] = useState(false);
  const initialState = useMemo(() => (restore && !stale ? restore.state : undefined), [restore, stale]);
  const stateRef = useRef<Record<string, unknown>>(initialState ?? {});
  const countFails = (s: Record<string, unknown>) => Object.entries(s).filter(([k, v]) => /^\$s\d+$/.test(k) && v === "fail").length;
  const [failCount, setFailCount] = useState<number>(() => countFails(initialState ?? {}));
  const errorsRef = useRef<OpenUIError[]>([]);
  const [retried, setRetried] = useState(0);
  const [saving, setSaving] = useState<null | { label: string }>(null);
  const [saveResult, setSaveResult] = useState<null | "saved" | "cap" | "quota">(null);

  // Load the bundled recording: a static file of this app, not NHTSA and not the model.
  useEffect(() => {
    let live = true;
    setLoad({ state: "loading" });
    fetch(`/presets/${meta.slug}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((file: PresetFile) => { if (live) setLoad({ state: "ready", file }); })
      .catch((e: Error) => { if (live) setLoad({ state: "error", reason: e.message }); });
    return () => { live = false; };
  }, [meta.slug, attempt]);

  const file = load.state === "ready" ? load.file : null;
  const ix = useMemo(() => (file ? buildIndex(file.snapshot) : null), [file]);

  // Replay with the live rhythm; a render retry shows the whole program at once.
  useEffect(() => {
    if (!file) return;
    errorsRef.current = [];
    if (retried > 0) { setText(stripFences(file.program)); setStreaming(false); return; }
    setStreaming(true);
    return replay(file.program, (t) => setText(stripFences(t)), () => setStreaming(false));
  }, [file, retried]);

  // Background recall check (R13): failures are ignored; the screen never waits for it.
  useEffect(() => {
    if (!file) return;
    const ctl = new AbortController();
    newRecallsSince(file.snapshot, { signal: ctl.signal, timeoutMs: 10_000 }).then(setNewRecalls).catch(() => {});
    return () => ctl.abort();
  }, [file]);

  // R14: a render error after the program settles gets one retry, then an error card.
  useEffect(() => {
    if (streaming || !file) return;
    const t = setTimeout(() => {
      if (errorsRef.current.length === 0) return;
      if (retried === 0) setRetried(1);
      else setRenderFailed(true);
    }, 300);
    return () => clearTimeout(t);
  }, [streaming, file, retried]);

  const toolProvider = useMemo(() => (ix ? {
    complaints_by_component: async (a: Record<string, unknown>) => complaintsByComponent(ix, a.component),
    recalls: async () => recallRows(ix),
  } : null), [ix]);
  const host: HostState = useMemo(() => ({
    ix,
    cuts,
    setCut: (source, dollars) => setCuts((c) => {
      const n = { ...c };
      if (dollars == null) delete n[source]; else n[source] = dollars;
      return n;
    }),
    dismissedRecalls,
    toggleRecallDismissed: (campaign) => setDismissedRecalls((d) => ({ ...d, [campaign]: !d[campaign] })),
    failCount,
  }), [ix, cuts, dismissedRecalls, failCount]);

  const doSave = (label: string) => {
    const base = { kind: "preset" as const, presetSlug: meta.slug, label, year: meta.year, make: meta.make, model: meta.model, pipeline: PIPELINE_VERSION };
    const entry: GarageEntry = { ...base, id: entryId(base), savedAt: new Date().toISOString(), state: stateRef.current, cuts };
    const r = saveToGarage(storage(), entry);
    // re-saving a car from an older pipeline replaces its old entry instead of keeping both
    if (r.ok && restore && restore.id !== entry.id && restore.label === label) removeFromGarage(storage(), restore.id);
    setGarage(r.ok ? loadGarage(storage()) : r.entries);
    setSaveResult(r.ok ? "saved" : r.reason);
    if (r.ok) setSaving(null);
  };

  return (
    <div className="hx-car" data-testid="car">
      <div className="hx-topbar">
        <button type="button" className="hx-quiet" onClick={() => home()} data-testid="back">← Cars</button>
        <div className="hx-topbar-actions">
          {file && (
            <button type="button" className="hx-inspect-btn" data-testid="inspect-openui" aria-expanded={inspectOpen} onClick={() => setInspectOpen((o) => !o)}>
              {inspectOpen ? "Hide OpenUI" : "Inspect OpenUI"}
            </button>
          )}
          <button type="button" className="hx-save" data-testid="save" disabled={!file || streaming}
            onClick={() => { setSaveResult(null); setSaving({ label: restore?.label ?? candidateLabel(garage, meta.label) }); }}>Save</button>
        </div>
      </div>
      {inspectOpen && file && (
        <section className="hx-inspect" data-testid="openui-inspector" aria-label="Generated OpenUI program">
          <div className="hx-inspect-head">
            <b>Generated OpenUI program</b>
            <span className="hx-muted">Render-time verified · 0 fabricated ODIs · 0 LLM calls on clicks</span>
          </div>
          <pre>{file.program}</pre>
        </section>
      )}
      {file && (
        <p className="hx-dataline" data-testid="dataline">
          NHTSA data as of {fmtDate(file.recordedAt)}
          {newRecalls.length > 0 && <span className="hx-badge" data-testid="recall-badge">{newRecalls.length} new recall{newRecalls.length === 1 ? "" : "s"} since then: {newRecalls.join(", ")}. Check nhtsa.gov/recalls.</span>}
        </p>
      )}
      {stale && <p className="hx-card-note" data-testid="stale-note">Saved with an older version of Hoodtap. Its checks changed, so your marks were cleared.</p>}
      {saving && (
        <form className="hx-saveform" data-testid="saveform" onSubmit={(e) => { e.preventDefault(); doSave(saving.label.trim() || meta.label); }}>
          <label>Name this car<input value={saving.label} maxLength={60} onChange={(e) => setSaving({ label: e.target.value })} data-testid="save-label" /></label>
          <button type="submit" data-testid="save-confirm">Save</button>
          <button type="button" className="hx-quiet" onClick={() => setSaving(null)}>Cancel</button>
        </form>
      )}
      {saveResult === "saved" && <p className="hx-toast" role="status" data-testid="saved">Saved to your garage.</p>}
      {saveResult === "cap" && (
        <div className="hx-error" role="alert" data-testid="garage-cap">
          <b>Your garage holds {GARAGE_CAP} cars.</b> Delete one, then save again.
          <GarageList garage={garage} remove={(id) => setGarage(removeFromGarage(storage(), id))} />
        </div>
      )}
      {saveResult === "quota" && (
        <div className="hx-error" role="alert" data-testid="garage-full">
          <b>Garage full.</b> This browser has no room left for saved cars. Delete a saved car and try again.
        </div>
      )}

      {load.state === "loading" && <p className="hx-muted" data-testid="loading">Loading the recorded scan…</p>}
      {load.state === "error" && (
        <ErrorCard reason={`Could not load this car (${load.reason}).`} retry={() => setAttempt((a) => a + 1)} home={home} />
      )}
      {renderFailed && <ErrorCard reason="This screen did not render." retry={() => { setRenderFailed(false); setRetried(0); setAttempt((a) => a + 1); }} home={home} />}
      {file && !renderFailed && (
        <EvidenceContext.Provider value={host}>
          <Renderer
            key={retried}
            response={text}
            library={library}
            isStreaming={streaming}
            initialState={initialState}
            toolProvider={toolProvider}
            publishObservability={false}
            onStateUpdate={(s) => { stateRef.current = s; setFailCount(countFails(s)); }}
            onError={(errs) => { errorsRef.current = errs.filter((e) => e.severity !== "warning"); }}
            onAction={(ev) => { if (ev.type === "Navigate") home("garage"); }}
          />
        </EvidenceContext.Provider>
      )}
    </div>
  );
}

function ErrorCard({ reason, retry, home }: { reason: string; retry: () => void; home: () => void }) {
  return (
    <div className="hx-error" role="alert" data-testid="error-card">
      <p>{reason}</p>
      <div className="hx-row">
        <button type="button" onClick={retry} data-testid="retry">Try again</button>
        <button type="button" className="hx-quiet" onClick={() => home()}>Pick another car</button>
      </div>
    </div>
  );
}
