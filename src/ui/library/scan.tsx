// Scan phase. Numbers on this screen always come from the host's NHTSA index, never from the
// model's arguments: the model only chooses what to show and where.
import { Suspense, lazy, useState } from "react";
import { action, defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod";
import { bodyOptions, BODIES, type Body } from "../../domain/request";
import { knownFamily, lookupNumber, type Complaint, type EvidenceIndex, type Recall } from "../../domain/evidence";
import { arr, nhtsaComplaintsUrl, nhtsaRecallUrl, num, readable, reports, str, titleCase, useHost, useVar } from "./context";
import { SHAPES, ZONES, heatColor, zoneAt, type Zone } from "./silhouettes";

const HoloCar3D = lazy(() => import("./HoloCar3D"));
const webglOk = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } })();

const zone = z.enum(ZONES);

export const ScanSummary = defineComponent({
  name: "ScanSummary",
  description: "Headline numbers for this model-year: owner complaints, recalls, crashes, fires, injuries.",
  props: z.object({ complaints: z.number(), recalls: z.number(), crashes: z.number().optional(), fires: z.number().optional(), injuries: z.number().optional() }),
  component: () => {
    const { ix } = useHost();
    if (!ix) return null;
    const t = ix.snap.totals;
    const cells: [string, number, string][] = [
      ["owner complaints", t.complaints, "complaints"],
      ["recalls", ix.snap.recalls.length, "recalls"],
      ["crashes", t.crashes, "crashes"],
      ["fires", t.fires, "fires"],
      ["injuries", t.injuries, "injuries"],
    ];
    return (
      <div className="ht-summary" data-testid="scansummary">
        {cells.map(([label, n, key]) => (
          <div key={key} className="ht-summary-cell" data-cell={key}>
            <b>{n.toLocaleString("en-US")}</b>
            <span>{label}</span>
          </div>
        ))}
        <p className="ht-summary-note">Raw NHTSA counts for this model year (not adjusted for total sales volume).</p>
      </div>
    );
  },
});

type ActionPlanLike = { steps?: { type?: string; target?: string; valueAST?: { k?: string; v?: unknown } }[] };
/** The family a HotZone's tap selects: the string in its @Set($zone, "...") step, if this car has it. */
export function zoneFamily(ix: EvidenceIndex | null, plan: unknown): string | null {
  if (!ix) return null;
  for (const s of arr<NonNullable<ActionPlanLike["steps"]>[number]>((plan as ActionPlanLike | null)?.steps)) {
    if (s.type === "set" && str(s.target).replace(/^\$/, "") === "zone" && s.valueAST?.k === "Str") return knownFamily(ix, s.valueAST.v);
  }
  return null;
}
const useZone = () => str(useVar("$zone")).toUpperCase();
/** Heat is the family's complaint count relative to this car's most-reported family (host numbers). */
const heatOf = (ix: EvidenceIndex, fam: string | null) => (fam ? (ix.famCount.get(fam) ?? 0) / Math.max(1, ix.topFams[0]?.[1] ?? 1) : 0.12);

export const HotZone = defineComponent({
  name: "HotZone",
  description: "A glowing area on the car silhouette. heat is 0..1 (share of complaints). count is how many complaints. action runs on tap (e.g. @Set($zone, \"ENGINE\")).",
  props: z.object({ zone, heat: z.number(), label: z.string(), count: z.number().optional(), action: action().optional() }),
  component: ({ props }) => {
    const { ix } = useHost();
    const trigger = useTriggerAction();
    const current = useZone();
    const fam = zoneFamily(ix, props.action);
    const count = fam && ix ? ix.famCount.get(fam) ?? 0 : null;
    const on = !!fam && current === fam;
    const heat = ix ? heatOf(ix, fam) : 0.12;
    return (
      <button type="button" className={`ht-zone${on ? " on" : ""}`} data-zone={str(props.zone)} data-family={fam ?? ""} aria-pressed={on}
        onClick={() => trigger(str(props.label), undefined, props.action)}>
        <i style={{ background: heatColor(heat) }} aria-hidden />
        <span className="ht-zone-label">{str(props.label) || (fam ? titleCase(fam) : str(props.zone))}</span>
        {count != null && <span className="ht-zone-count" data-count={count}>{reports(count)}</span>}
      </button>
    );
  },
});

export const CarThermal = defineComponent({
  name: "CarThermal",
  description: "Thermal-camera car silhouette for the body type, with HotZone hot spots.",
  props: z.object({ body: z.enum(BODIES), zones: z.array(HotZone.ref) }),
  component: ({ props, renderNode }) => {
    const { ix } = useHost();
    const current = useZone();
    const allowed = bodyOptions(ix?.snap.car.vehicleType ?? []);
    // R10: the model picks from the vPIC class subset; outside it, the host uses the subset's first shape.
    const body: Body = allowed.includes(props.body as Body) ? (props.body as Body) : allowed[0];
    const shape = SHAPES[body];
    const zones = arr<{ props?: { zone?: unknown; action?: unknown } }>(props.zones);
    const used = new Map<string, number>();
    const [is3D, setIs3D] = useState(webglOk);
    const trigger = useTriggerAction();
    const blobs = zones.map((z0, i) => {
      const zn = (ZONES as readonly string[]).includes(str(z0.props?.zone)) ? (str(z0.props?.zone) as Zone) : "cabin";
      const k = used.get(zn) ?? 0;
      used.set(zn, k + 1);
      const [x, y] = zoneAt(body, zn);
      const fam = zoneFamily(ix, z0.props?.action);
      const heat = ix ? heatOf(ix, fam) : 0.12;
      const on = !!fam && current === fam;
      return { key: i, x: x + k * 14, y: y - k * 8, r: 16 + 34 * heat, heat, on };
    });
    const holoZones = zones.map((z0) => {
      const zn = (ZONES as readonly string[]).includes(str(z0.props?.zone)) ? (str(z0.props?.zone) as Zone) : "cabin";
      const fam = zoneFamily(ix, z0.props?.action);
      const count = fam && ix ? ix.famCount.get(fam) ?? 0 : 0;
      return { zone: zn, family: fam, heat: ix ? heatOf(ix, fam) : 0.12, count, on: !!fam && current === fam, action: z0.props?.action };
    });
    const onSelectZone = (zn: Zone, label: string, act?: unknown) => {
      if (act) { trigger(label, undefined, act); return; }
      const z = zones.find((z0) => (ZONES as readonly string[]).includes(str(z0.props?.zone)) && str(z0.props?.zone) === zn);
      if (z?.props?.action) trigger(label, undefined, z.props.action);
    };
    return (
      <figure className="ht-thermal" data-testid="carthermal" data-body={body}>
        {is3D && webglOk ? (
          <Suspense fallback={<p className="ht-muted" style={{ padding: 20 }}>Loading 3D scanner…</p>}>
            <HoloCar3D body={body} zones={holoZones} ix={ix} onSelectZone={onSelectZone} onToggle2D={() => setIs3D(false)} />
          </Suspense>
        ) : (
          <svg viewBox="0 0 400 150" role="img" aria-label={`Thermal view of a ${body}: hotter areas have more owner complaints`}>
            <defs>
              <linearGradient id="ht-cold" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#2a0f45" />
                <stop offset="1" stopColor="#12061f" />
              </linearGradient>
              {blobs.map((b) => (
                <radialGradient key={b.key} id={`ht-blob-${b.key}`}>
                  <stop offset="0" stopColor={heatColor(b.heat)} stopOpacity="0.95" />
                  <stop offset="0.55" stopColor={heatColor(b.heat * 0.7)} stopOpacity="0.55" />
                  <stop offset="1" stopColor={heatColor(0)} stopOpacity="0" />
                </radialGradient>
              ))}
              <clipPath id="ht-body-clip"><path d={shape.path} /></clipPath>
            </defs>
            <path d={shape.path} fill="url(#ht-cold)" stroke="#6b3fa0" strokeWidth="1.5" />
            <g clipPath="url(#ht-body-clip)" style={{ mixBlendMode: "screen" }}>
              {blobs.map((b) => <circle key={b.key} cx={b.x} cy={b.y} r={b.r} fill={`url(#ht-blob-${b.key})`} />)}
            </g>
            {shape.wheels.map((x) => (
              <g key={x}>
                <circle cx={x} cy={118} r={shape.r} fill="#0c0414" stroke="#6b3fa0" strokeWidth="1.5" />
                <circle cx={x} cy={118} r={shape.r * 0.45} fill="#1d0a33" />
              </g>
            ))}
            {blobs.filter((b) => b.on).map((b) => <circle key={`ring-${b.key}`} cx={b.x} cy={b.y} r={12} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="3 3" />)}
          </svg>
        )}
        <figcaption className="ht-zones">{renderNode(zones)}</figcaption>
        {!is3D && webglOk && (
          <button type="button" className="ht-holo-toggle" onClick={() => setIs3D(true)} style={{ marginTop: 6 }}>3D Holo</button>
        )}
      </figure>
    );
  },
});

export const RecallTag = defineComponent({
  name: "RecallTag",
  description: "An official NHTSA recall pinned to a zone. campaign is the NHTSA campaign number exactly as given.",
  props: z.object({ campaign: z.string(), zone, title: z.string(), remedy: z.string().optional() }),
  component: ({ props }) => {
    const { ix } = useHost();
    const hit = ix ? lookupNumber(ix, props.campaign) : null;
    if (!hit || hit.kind !== "recall") return null; // not a real campaign of this car: never shown
    return <RecallCard key={hit.recall.campaign} r={hit.recall} />;
  },
});

function RecallCard({ r }: { r: Recall }) {
  const [open, setOpen] = useState(false);
  const park = r.parkIt || r.parkOutSide;
  return (
    <article className={`ht-recall${park ? " park" : ""}`} data-testid="recalltag" data-campaign={r.campaign}>
      <div className="ht-recall-top">
        <a className="ht-chip ht-chip-recall ht-nhtsa-link" href={nhtsaRecallUrl(r.campaign)} target="_blank" rel="noopener noreferrer">Recall {r.campaign}</a>
        <button type="button" className="ht-recall-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="ht-recall-title">{titleCase(r.group)}</span>
        </button>
      </div>
      {park && <p className="ht-recall-park">NHTSA says: {r.parkIt ? "do not drive this car until fixed" : "park it outside, away from buildings"}.</p>}
      {r.consequence && <p className="ht-recall-text">{r.consequence}</p>}
      {open && (
        <div className="ht-recall-more">
          <p>{r.summary}</p>
          {r.remedy && <p><b>Fix:</b> {r.remedy}</p>}
          <p className="ht-muted">
            Ask the seller for proof this recall was done, or check the VIN at{" "}
            <a className="ht-nhtsa-link" href={nhtsaRecallUrl(r.campaign)} target="_blank" rel="noopener noreferrer">nhtsa.gov/recalls ({r.campaign})</a>.
          </p>
        </div>
      )}
    </article>
  );
}

type Row = { odi?: unknown };
export const ComplaintList = defineComponent({
  name: "ComplaintList",
  description: "Owner complaints as quote strips. rows come from Query(\"complaints_by_component\", ...).rows.",
  props: z.object({ rows: z.array(z.any()) }),
  component: ({ props }) => {
    const { ix } = useHost();
    const current = useZone();
    if (!ix) return null;
    // Rows are re-read from the host index by ODI, so only real complaints of this car can appear.
    const rows = arr<Row>(props.rows).map((r) => ix.byOdi.get(str(r.odi))).filter((c): c is Complaint => !!c);
    const fam = knownFamily(ix, current);
    const total = fam ? ix.famCount.get(fam) ?? 0 : rows.length;
    return <Quotes key={fam ?? ""} rows={rows} heading={fam ? `${titleCase(fam)}: ${reports(total)}` : "Owner reports"} nhtsaUrl={nhtsaComplaintsUrl(ix)} />;
  },
});

function Quotes({ rows, heading, nhtsaUrl }: { rows: Complaint[]; heading: string; nhtsaUrl: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows.slice(0, 25) : rows.slice(0, 5);
  return (
    <section className="ht-complaints" data-testid="complaintlist" aria-live="polite">
      <h3>{heading}</h3>
      {shown.length === 0 && <p className="ht-muted">No owner reports for this area.</p>}
      <ol>
        {shown.map((c) => (
          <li key={c.odi} data-odi={c.odi}>
            <div className="ht-quote-meta">
              <a className="ht-nhtsa-link" href={nhtsaUrl} target="_blank" rel="noopener noreferrer">ODI {c.odi}</a>
              {c.date && <span>{c.date.slice(-4)}</span>}
              {c.crash && <span className="ht-chip ht-chip-danger">crash</span>}
              {c.fire && <span className="ht-chip ht-chip-danger">fire</span>}
              {num(c.mph[0]) != null && <span className="ht-chip">{c.mph.join("–")} mph</span>}
            </div>
            <q>{readable(c.text)}</q>
          </li>
        ))}
      </ol>
      {!all && rows.length > 5 && <button type="button" className="ht-link" onClick={() => setAll(true)}>Show {Math.min(25, rows.length) - 5} more</button>}
    </section>
  );
}
