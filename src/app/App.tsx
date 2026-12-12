// Hoodtap shell. Stage B: three instant recorded presets (0 model calls), live custom US car lookup
// via NHTSA + /api/generate SSE stream, and local Garage Compare (0 model calls).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { buildIndex, buildPayload, compactSnapshot, complaintsByComponent, payloadOdis, recallRows, type CarId, type Snapshot } from "../domain/evidence";
import { fetchCarSnapshot, newRecallsSince, NhtsaError } from "../domain/nhtsa";
import { readStream, StreamError, stripFences } from "../domain/stream";
import { library } from "../ui/library";
import { carName, EvidenceContext, type HostState } from "../ui/library/context";
import { createBatcher, replay } from "./batcher";
import { summarizeForCompare, type CompareRow } from "./compare";
import { GARAGE_CAP, candidateLabel, entryId, loadGarage, removeFromGarage, saveToGarage, type GarageEntry } from "./garage";
import { PIPELINE_VERSION } from "./pipeline";
import { PRESETS, type PresetFile, type PresetMeta } from "./presets";

type CarTarget =
  | { kind: "preset"; meta: PresetMeta; restore?: GarageEntry }
  | { kind: "custom"; car: CarId; label: string; restore?: GarageEntry };

type View =
  | { kind: "home"; focus?: "garage" }
  | { kind: "compare" }
  | { kind: "car"; target: CarTarget };

const store: Storage | null = (() => { try { return window.localStorage; } catch { return null; } })();
const noStore = { getItem: () => null, setItem: () => { throw new Error("storage unavailable"); } };
const storage = () => store ?? noStore;

/** Live model calls this session (0 for presets and clicks; incremented only on /api/generate). */
let modelCalls = 0;
export const countModelCall = () => ++modelCalls;

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function App() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [garage, setGarage] = useState<GarageEntry[]>(() => loadGarage(storage()));
  const [calls, setCalls] = useState<number>(modelCalls);

  const onModelCall = useCallback(() => {
    setCalls(countModelCall());
  }, []);

  const home = useCallback((focus?: "garage") => {
    setView({ kind: "home", focus });
    setGarage(loadGarage(storage()));
  }, []);

  const openPreset = useCallback((meta: PresetMeta, restore?: GarageEntry) => {
    setView({ kind: "car", target: { kind: "preset", meta, restore } });
  }, []);

  const openCustom = useCallback((car: CarId, restore?: GarageEntry) => {
    const label = restore?.label ?? carName(car.year, car.make, car.model);
    setView({ kind: "car", target: { kind: "custom", car, label, restore } });
  }, []);

  const openGarageEntry = useCallback((e: GarageEntry) => {
    if (e.kind === "custom" && e.program && e.snapshot) {
      openCustom({ year: e.year, make: e.make, model: e.model }, e);
      return;
    }
    const meta = PRESETS.find((p) => p.slug === e.presetSlug);
    if (meta) openPreset(meta, e);
  }, [openCustom, openPreset]);

  const openCompare = useCallback(() => {
    setGarage(loadGarage(storage()));
    setView({ kind: "compare" });
  }, []);

  const carKey = view.kind === "car"
    ? view.target.kind === "preset"
      ? `preset:${view.target.meta.slug}:${view.target.restore?.id ?? ""}`
      : `custom:${view.target.car.year}-${view.target.car.make}-${view.target.car.model}:${view.target.restore?.id ?? ""}`
    : "";

  return (
    <div className="hx">
      {view.kind === "home" ? (
        <Home
          garage={garage}
          focus={view.focus}
          openPreset={openPreset}
          openCustom={openCustom}
          openEntry={openGarageEntry}
          openCompare={openCompare}
          remove={(id) => setGarage(removeFromGarage(storage(), id))}
        />
      ) : view.kind === "compare" ? (
        <CompareView garage={garage} home={home} openEntry={openGarageEntry} />
      ) : (
        <CarView
          key={carKey}
          target={view.target}
          home={home}
          openCompare={openCompare}
          garage={garage}
          setGarage={setGarage}
          onModelCall={onModelCall}
        />
      )}
      <footer className="hx-foot" data-testid="footer">
        <span data-testid="model-calls">Model calls this session: {calls}</span>
        <span>0 LLM calls on clicks · Reactive OpenUI program verified against NHTSA complaints and recalls</span>
      </footer>
    </div>
  );
}

function Home({
  garage, focus, openPreset, openCustom, openEntry, openCompare, remove,
}: {
  garage: GarageEntry[];
  focus?: "garage";
  openPreset: (m: PresetMeta) => void;
  openCustom: (c: CarId) => void;
  openEntry: (e: GarageEntry) => void;
  openCompare: () => void;
  remove: (id: string) => void;
}) {
  const garageRef = useRef<HTMLElement>(null);
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => { if (focus === "garage") garageRef.current?.scrollIntoView?.(); }, [focus]);

  const onSubmitLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const y = Number(year.trim());
    const mk = make.trim().toUpperCase();
    const md = model.trim().toUpperCase();
    if (!Number.isInteger(y) || y < 1950 || y > 2100) {
      setLookupError("Enter a valid 4-digit model year (e.g. 2016).");
      return;
    }
    if (!mk || mk.length > 40) {
      setLookupError("Enter a car make (e.g. Subaru or Toyota).");
      return;
    }
    if (!md || md.length > 60) {
      setLookupError("Enter a car model (e.g. Outback or Camry).");
      return;
    }
    setLookupError(null);
    openCustom({ year: y, make: mk, model: md });
  };

  return (
    <main className="hx-home" data-testid="home">
      <header className="hx-hero">
        <p className="hx-logo">Hoodtap</p>
        <h1>Walk around a used car with what owners told NHTSA</h1>
        <p className="hx-lede">A thermal map of where this model-year breaks, a checklist for the seller's lot, and the recalls to ask about. Every number links to a real NHTSA owner complaint or recall.</p>
      </header>

      <section className="hx-lookup" aria-labelledby="lookup-h">
        <div className="hx-lookup-head">
          <h2 id="lookup-h">Inspect any US car</h2>
          <span className="hx-muted">Live NHTSA data + OpenUI</span>
        </div>
        <form className="hx-lookup-form" data-testid="custom-lookup-form" onSubmit={onSubmitLookup} noValidate>
          <label>
            <span>Year</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="2016"
              value={year}
              onChange={(e) => { setYear(e.target.value); setLookupError(null); }}
              data-testid="lookup-year"
            />
          </label>
          <label>
            <span>Make</span>
            <input
              type="text"
              maxLength={40}
              placeholder="Subaru"
              value={make}
              onChange={(e) => { setMake(e.target.value); setLookupError(null); }}
              data-testid="lookup-make"
            />
          </label>
          <label>
            <span>Model</span>
            <input
              type="text"
              maxLength={60}
              placeholder="Outback"
              value={model}
              onChange={(e) => { setModel(e.target.value); setLookupError(null); }}
              data-testid="lookup-model"
            />
          </label>
          <button type="submit" className="hx-lookup-btn" data-testid="lookup-submit">Inspect</button>
        </form>
        <p className="hx-lookup-hint">Try e.g. 2016 Subaru Outback or 2019 Toyota Camry. Uses public NHTSA records and 1 live OpenUI generation.</p>
        {lookupError && <p className="hx-lookup-err" role="alert" data-testid="lookup-error">{lookupError}</p>}
      </section>

      <section aria-labelledby="pick">
        <h2 id="pick">Pick a car <span className="hx-muted">instant · 0 model calls</span></h2>
        <ul className="hx-presets">
          {PRESETS.map((p) => (
            <li key={p.slug}>
              <button type="button" className="hx-card" data-preset={p.slug} onClick={() => openPreset(p)}>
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
        <div className="hx-garage-head">
          <h2 id="garage-h">Saved cars <span className="hx-muted">{garage.length}/{GARAGE_CAP}</span></h2>
          {garage.length >= 2 && (
            <button type="button" className="hx-compare-btn" data-testid="compare-btn" onClick={openCompare}>
              Compare ({garage.length})
            </button>
          )}
        </div>
        {garage.length === 0 ? (
          <p className="hx-muted" data-testid="garage-empty">No saved cars yet. Open a car, mark your checks, then tap Save.</p>
        ) : (
          <GarageList garage={garage} openEntry={openEntry} remove={remove} />
        )}
      </section>
    </main>
  );
}

function GarageList({ garage, openEntry, remove }: { garage: GarageEntry[]; openEntry?: (e: GarageEntry) => void; remove: (id: string) => void }) {
  return (
    <ul className="hx-garage" data-testid="garage">
      {garage.map((e) => {
        const canOpen = e.kind === "custom" ? !!(e.program && e.snapshot) : PRESETS.some((p) => p.slug === e.presetSlug);
        const marks = Object.entries(e.state).filter(([k, v]) => /^\$s\d+$/.test(k) && (v === "pass" || v === "fail")).length;
        return (
          <li key={e.id} data-entry={e.label}>
            <div>
              <b>{e.label}</b>
              <span className="hx-muted">{marks} checks marked · saved {fmtDate(e.savedAt)}</span>
            </div>
            {openEntry && canOpen && <button type="button" data-open={e.label} onClick={() => openEntry(e)}>Open</button>}
            <button type="button" className="hx-quiet" data-delete={e.label} onClick={() => remove(e.id)} aria-label={`Delete ${e.label}`}>Delete</button>
          </li>
        );
      })}
    </ul>
  );
}

function CompareView({ garage, home, openEntry }: { garage: GarageEntry[]; home: (f?: "garage") => void; openEntry: (e: GarageEntry) => void }) {
  const [presetFiles, setPresetFiles] = useState<Record<string, PresetFile>>({});

  useEffect(() => {
    const slugs = [...new Set(garage.filter((e) => e.kind === "preset" && e.presetSlug).map((e) => e.presetSlug!))];
    if (slugs.length === 0) return;
    let live = true;
    Promise.all(slugs.map((slug) =>
      fetch(`/presets/${slug}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((f: PresetFile | null) => [slug, f] as const)
        .catch(() => [slug, null] as const),
    )).then((pairs) => {
      if (!live) return;
      const map: Record<string, PresetFile> = {};
      for (const [slug, f] of pairs) if (f) map[slug] = f;
      setPresetFiles(map);
    });
    return () => { live = false; };
  }, [garage]);

  const rows: CompareRow[] = useMemo(() => garage.map((e) => {
    const pf = e.kind === "preset" && e.presetSlug ? presetFiles[e.presetSlug] : undefined;
    return summarizeForCompare(e, pf?.snapshot, pf?.program);
  }), [garage, presetFiles]);

  return (
    <main className="hx-compare" data-testid="compare-view">
      <div className="hx-topbar">
        <button type="button" className="hx-quiet" onClick={() => home("garage")} data-testid="compare-back">← Saved cars</button>
        <span className="hx-muted">100% local · 0 LLM calls</span>
      </div>
      <header className="hx-compare-hdr">
        <h1>Compare saved cars</h1>
        <p className="hx-muted">Side-by-side NHTSA record, your failed checks, walk-away status, and asking prices.</p>
      </header>
      {rows.length < 2 ? (
        <p className="hx-muted">Save at least 2 cars to compare them side by side.</p>
      ) : (
        <div className="hx-compare-grid">
          {rows.map((r) => (
            <article key={r.entry.id} className={`hx-compare-card${r.walkAway ? " walkaway" : ""}`} data-testid="compare-card" data-compare-label={r.entry.label}>
              <div className="hx-compare-top">
                <div>
                  <h2>{r.entry.label}</h2>
                  <p className="hx-muted">{r.entry.year} {r.entry.make} {r.entry.model}</p>
                </div>
                <span className={`hx-compare-status${r.walkAway ? " danger" : " ok"}`} data-testid="compare-walkaway">
                  {r.walkAway ? "WALK AWAY" : "No deal-breaker"}
                </span>
              </div>
              <dl className="hx-compare-stats">
                <div>
                  <dt>NHTSA complaints</dt>
                  <dd>{r.complaints != null ? r.complaints.toLocaleString("en-US") : "…"}</dd>
                </div>
                <div>
                  <dt>Recalls</dt>
                  <dd>{r.recalls != null ? r.recalls.toLocaleString("en-US") : "…"}</dd>
                </div>
                <div>
                  <dt>Crashes / Fires</dt>
                  <dd>{r.crashes != null && r.fires != null ? `${r.crashes} / ${r.fires}` : "…"}</dd>
                </div>
                <div>
                  <dt>Failed checks</dt>
                  <dd className={r.fails > 0 ? "hx-stat-danger" : ""}>{r.fails}</dd>
                </div>
                <div>
                  <dt>Asking price</dt>
                  <dd>{r.asking > 0 ? usd(r.asking) : "—"}</dd>
                </div>
                {r.offer != null && (
                  <div>
                    <dt>Opening offer</dt>
                    <dd className="hx-stat-amber">{usd(r.offer)}</dd>
                  </div>
                )}
              </dl>
              <button type="button" className="hx-compare-open" onClick={() => openEntry(r.entry)}>Open inspection →</button>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}

type LiveError = { title: string; detail: string; canRetry: boolean };
type LoadedCar = { snapshot: Snapshot; recordedAt: string; program: string | null };

function friendlyGenerateError(status: number, errCode?: string): LiveError {
  if (status === 503 || errCode === "live_unavailable") {
    return {
      title: "Live lookup is temporarily unavailable",
      detail: "The live model service is not available right now. You can still inspect any of the 3 instant presets with 0 wait.",
      canRetry: true,
    };
  }
  if (status === 429 || errCode === "daily_cap") {
    return {
      title: errCode === "daily_cap" ? "Daily live lookup cap reached" : "Too many live lookups right now",
      detail: "Please wait a minute and try again, or open one of the 3 instant presets.",
      canRetry: true,
    };
  }
  if (status === 400 || status === 413) {
    return {
      title: "Invalid vehicle lookup",
      detail: errCode ? `The request was rejected (${errCode}). Check the year, make, and model and try again.` : "Check the year, make, and model and try again.",
      canRetry: false,
    };
  }
  return {
    title: "Could not generate the inspection screen",
    detail: `The live generator returned HTTP ${status}. Try again or pick one of the 3 instant presets.`,
    canRetry: true,
  };
}

function CarView({
  target, home, openCompare, garage, setGarage, onModelCall,
}: {
  target: CarTarget;
  home: (f?: "garage") => void;
  openCompare: () => void;
  garage: GarageEntry[];
  setGarage: (g: GarageEntry[]) => void;
  onModelCall: () => void;
}) {
  const restore = target.restore;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<LoadedCar | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<LiveError | null>(null);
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
  const abortRef = useRef<AbortController | null>(null);

  const carLabel = target.kind === "preset" ? target.meta.label : target.label;

  // Load preset, restore saved custom car, OR run live NHTSA + /api/generate SSE stream.
  useEffect(() => {
    let live = true;
    const ctl = new AbortController();
    abortRef.current = ctl;
    errorsRef.current = [];
    setError(null);
    setLoaded(null);
    setText(null);
    setStreaming(true);

    if (target.kind === "preset") {
      setProgress("Loading the recorded scan…");
      let stopReplay: (() => void) | null = null;
      fetch(`/presets/${target.meta.slug}.json`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((file: PresetFile) => {
          if (!live) return;
          setLoaded({ snapshot: file.snapshot, recordedAt: file.recordedAt, program: file.program });
          setProgress(null);
          if (retried > 0) { setText(stripFences(file.program)); setStreaming(false); return; }
          stopReplay = replay(file.program, (t) => setText(stripFences(t)), () => setStreaming(false));
        })
        .catch((e: Error) => {
          if (!live || ctl.signal.aborted) return;
          setProgress(null);
          setStreaming(false);
          setError({ title: `Could not load this car (${e.message}).`, detail: "Try again or pick another car.", canRetry: true });
        });
      return () => { live = false; ctl.abort(); stopReplay?.(); };
    }

    // Restoring a saved custom car: 0 model calls, 0 NHTSA fetch.
    if (target.restore?.kind === "custom" && target.restore.program && target.restore.snapshot) {
      const savedProgram = target.restore.program;
      const savedSnap = target.restore.snapshot;
      setLoaded({ snapshot: savedSnap, recordedAt: savedSnap.fetchedAt, program: savedProgram });
      setProgress(null);
      if (retried > 0) { setText(stripFences(savedProgram)); setStreaming(false); return () => { live = false; ctl.abort(); }; }
      const stopReplay = replay(savedProgram, (t) => setText(stripFences(t)), () => setStreaming(false));
      return () => { live = false; ctl.abort(); stopReplay(); };
    }

    // Live custom car lookup: NHTSA -> buildPayload -> POST /api/generate (SSE) -> batcher -> Renderer.
    let batcher: ReturnType<typeof createBatcher> | null = null;
    (async () => {
      try {
        setProgress(`Fetching NHTSA complaints & recalls for ${carLabel}…`);
        const snap = await fetchCarSnapshot(target.car, { signal: ctl.signal });
        if (!live) return;
        if (snap.totals.complaints === 0 && snap.recalls.length === 0) {
          setProgress(null);
          setStreaming(false);
          setError({
            title: `No NHTSA records found for ${carLabel}`,
            detail: "Double-check the year, make, and model spelling (e.g. CR-V, F-150) or explore one of the 3 instant presets.",
            canRetry: false,
          });
          return;
        }
        setLoaded({ snapshot: snap, recordedAt: snap.fetchedAt, program: null });
        const payload = buildPayload(buildIndex(snap));
        setProgress(`Found ${snap.totals.complaints.toLocaleString("en-US")} complaints & ${snap.recalls.length} recalls — generating bespoke OpenUI program…`);
        onModelCall();
        const startedAt = performance.now();
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(payload),
          signal: ctl.signal,
        });
        if (!live) return;
        if (!res.ok) {
          let errCode: string | undefined;
          try { const j = await res.json(); if (j && typeof j.error === "string") errCode = j.error; } catch { /* ignore */ }
          setProgress(null);
          setStreaming(false);
          setError(friendlyGenerateError(res.status, errCode));
          return;
        }
        batcher = createBatcher((t) => { if (live) setText(stripFences(t)); }, 50);
        const result = await readStream(res, (delta) => {
          if (!live) return;
          setProgress("Streaming bespoke OpenUI screens…");
          batcher?.push(delta);
        }, () => performance.now(), startedAt);
        if (!live) return;
        batcher.end();
        const clean = stripFences(result.text);
        setText(clean);
        setLoaded({ snapshot: snap, recordedAt: snap.fetchedAt, program: clean });
        setProgress(null);
        setStreaming(false);
      } catch (e) {
        if (!live || ctl.signal.aborted) return;
        batcher?.cancel();
        setProgress(null);
        setStreaming(false);
        if (e instanceof NhtsaError) {
          setError({ title: e.message, detail: "NHTSA did not respond in time. Try again or pick one of the 3 instant presets.", canRetry: true });
        } else if (e instanceof StreamError) {
          setError({ title: `Generation interrupted (${e.message})`, detail: "The OpenUI stream ended before finishing. Try again or pick an instant preset.", canRetry: true });
        } else {
          setError({ title: "Could not complete live lookup", detail: "Check your connection and try again, or open one of the 3 instant presets.", canRetry: true });
        }
      }
    })();

    return () => { live = false; ctl.abort(); batcher?.cancel(); };
  }, [target, attempt, retried, carLabel, onModelCall]);

  const ix = useMemo(() => (loaded ? buildIndex(loaded.snapshot) : null), [loaded]);

  // Background recall check for recorded presets/restored cars (R13): failures are ignored.
  useEffect(() => {
    if (!loaded || (target.kind === "custom" && !target.restore)) return;
    const ctl = new AbortController();
    newRecallsSince(loaded.snapshot, { signal: ctl.signal, timeoutMs: 10_000 }).then(setNewRecalls).catch(() => {});
    return () => ctl.abort();
  }, [loaded, target]);

  // R14: a render error after the program settles gets one retry, then an error card.
  useEffect(() => {
    if (streaming || !loaded?.program) return;
    const t = setTimeout(() => {
      if (errorsRef.current.length === 0) return;
      if (retried === 0) setRetried(1);
      else setRenderFailed(true);
    }, 300);
    return () => clearTimeout(t);
  }, [streaming, loaded?.program, retried]);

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
    if (!loaded || !ix) return;
    const base = target.kind === "preset"
      ? { kind: "preset" as const, presetSlug: target.meta.slug, label, year: target.meta.year, make: target.meta.make, model: target.meta.model, pipeline: PIPELINE_VERSION }
      : {
        kind: "custom" as const,
        label,
        year: target.car.year,
        make: target.car.make,
        model: target.car.model,
        pipeline: PIPELINE_VERSION,
        program: loaded.program ?? undefined,
        snapshot: compactSnapshot(loaded.snapshot, payloadOdis(buildPayload(ix))),
      };
    const entry: GarageEntry = { ...base, id: entryId(base), savedAt: new Date().toISOString(), state: stateRef.current, cuts };
    const r = saveToGarage(storage(), entry);
    if (r.ok && restore && restore.id !== entry.id && restore.label === label) removeFromGarage(storage(), restore.id);
    setGarage(r.ok ? loadGarage(storage()) : r.entries);
    setSaveResult(r.ok ? "saved" : r.reason);
    if (r.ok) setSaving(null);
  };

  const programText = loaded?.program ?? text;

  return (
    <div className="hx-car" data-testid="car">
      <div className="hx-topbar">
        <button type="button" className="hx-quiet" onClick={() => { abortRef.current?.abort(); home(); }} data-testid="back">← Cars</button>
        <div className="hx-topbar-actions">
          {programText && (
            <button type="button" className="hx-inspect-btn" data-testid="inspect-openui" aria-expanded={inspectOpen} onClick={() => setInspectOpen((o) => !o)}>
              {inspectOpen ? "Hide OpenUI" : "Inspect OpenUI"}
            </button>
          )}
          <button type="button" className="hx-save" data-testid="save" disabled={!loaded?.program || streaming}
            onClick={() => { setSaveResult(null); setSaving({ label: restore?.label ?? candidateLabel(garage, carLabel) }); }}>Save</button>
        </div>
      </div>

      {inspectOpen && programText && (
        <section className="hx-inspect" data-testid="openui-inspector" aria-label="Generated OpenUI program">
          <div className="hx-inspect-head">
            <b>Generated OpenUI program</b>
            <span className="hx-muted">Render-time verified · 0 fabricated ODIs · 0 LLM calls on clicks</span>
          </div>
          <pre>{programText}</pre>
        </section>
      )}

      {loaded && (
        <p className="hx-dataline" data-testid="dataline">
          NHTSA data as of {fmtDate(loaded.recordedAt)}
          {newRecalls.length > 0 && <span className="hx-badge" data-testid="recall-badge">{newRecalls.length} new recall{newRecalls.length === 1 ? "" : "s"} since then: {newRecalls.join(", ")}. Check nhtsa.gov/recalls.</span>}
        </p>
      )}
      {stale && <p className="hx-card-note" data-testid="stale-note">Saved with an older version of Hoodtap. Its checks changed, so your marks were cleared.</p>}
      {saving && (
        <form className="hx-saveform" data-testid="saveform" onSubmit={(e) => { e.preventDefault(); doSave(saving.label.trim() || carLabel); }}>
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

      {progress && !error && (
        <div className="hx-progress" role="status" data-testid={target.kind === "preset" ? "loading" : "live-progress"}>
          <span>{progress}</span>
          {target.kind === "custom" && (
            <button type="button" className="hx-quiet" data-testid="live-cancel" onClick={() => { abortRef.current?.abort(); home(); }}>Cancel</button>
          )}
        </div>
      )}

      {error && (
        <ErrorCard
          reason={error.title}
          detail={error.detail}
          retry={error.canRetry ? () => setAttempt((a) => a + 1) : undefined}
          home={() => home()}
        />
      )}

      {renderFailed && (
        <ErrorCard
          reason="This screen did not render."
          detail="Try again or pick another car."
          retry={() => { setRenderFailed(false); setRetried(0); setAttempt((a) => a + 1); }}
          home={() => home()}
        />
      )}

      {loaded && text != null && !renderFailed && !error && (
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
            onAction={(ev) => {
              if (ev.type === "Navigate") {
                const screen = (ev as { params?: { screen?: unknown } }).params?.screen;
                if (screen === "compare" && garage.length >= 2) openCompare();
                else home("garage");
              }
            }}
          />
        </EvidenceContext.Provider>
      )}
    </div>
  );
}

function ErrorCard({ reason, detail, retry, home }: { reason: string; detail?: string; retry?: () => void; home: () => void }) {
  return (
    <div className="hx-error" role="alert" data-testid="error-card">
      <p><b>{reason}</b></p>
      {detail && <p className="hx-muted">{detail}</p>}
      <div className="hx-row">
        {retry && <button type="button" onClick={retry} data-testid="retry">Try again</button>}
        <button type="button" className="hx-quiet" onClick={() => home()} data-testid="error-home">Back to instant presets</button>
      </div>
    </div>
  );
}
