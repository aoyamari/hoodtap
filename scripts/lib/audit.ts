// Audits a generated program against the car's NHTSA evidence with the same host checks the screen
// uses (checkStep, checkLamp, checkCited, lookupNumber). Shared by the eval gate and the recorder.
import { createParser } from "@openuidev/react-lang";
import { CAMPAIGN_RE, ODI_RE, checkCited, checkLamp, checkStep, type EvidenceIndex } from "../../src/domain/evidence";
import { bodyOptions, type Body } from "../../src/domain/request";
import { library } from "../../src/ui/library";

type Props = Record<string, unknown>;
const lit = (n: any): any => (n == null || typeof n !== "object" ? n : Array.isArray(n) ? n.map(lit)
  : n.k === "Str" || n.k === "Num" || n.k === "Bool" ? n.v : n.k === "Null" ? null : n.k === "Arr" ? n.els.map(lit) : n.k ? { dynamic: n.k } : n);

/** Props of every component named `want` in the parse tree (element nodes and unevaluated AST nodes). */
export function collect(root: unknown, want: string): Props[] {
  const out = new Map<unknown, Props>();
  const seen = new Set<unknown>();
  const walk = (n: any) => {
    if (!n || typeof n !== "object" || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === "element" && n.typeName === want) out.set(n.statementId ?? n.componentId ?? out.size, n.props);
    if (n.k === "Comp" && n.name === want && n.mappedProps) out.set(n.componentId ?? `ast${out.size}`, Object.fromEntries(Object.entries(n.mappedProps).map(([k, v]) => [k, lit(v)])));
    for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
  };
  walk(root);
  return [...out.values()];
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => x != null).map(String) : []);

export type StepRow = { name: string; family: string | null; source: string | null; recall: string | null; cited: number; kept: number; offFamily: number; notFound: number; shown: number; need: number; topUps: number; ok: boolean; hidden: boolean; shifted: boolean; partOverridden: boolean };
export type Audit = {
  parseErrors: string[];
  steps: StepRow[];
  invented: string[];
  recallGroups: string[];
  coveredGroups: string[];
  bodyModel: string | null;
  bodyShown: Body | null;
  lamps: { total: number; hidden: number; kept: number; dropped: number };
  bands: { total: number; hidden: number; kept: number; dropped: number };
  rules: { total: number; labeled: number; kept: number; dropped: number };
  hiddenRecallTags: number;
  hiddenLeverage: number;
};

export function auditProgram(program: string, ix: EvidenceIndex): Audit {
  const r = createParser(library.toJSONSchema(), "App").parse(program) as any;
  const parseErrors = (r.meta?.errors ?? []).filter((e: any) => e.severity !== "warning").map((e: any) => `${e.code}: ${String(e.message).slice(0, 160)}`);
  const invented: string[] = [];
  const steps: StepRow[] = [];
  const covered = new Set<string>();
  for (const p of collect(r.root, "InspectionStep")) {
    const c = checkStep(ix, p);
    const rec = p.recall == null || p.recall === "" ? null : p.recall;
    const shifted = (rec != null && !(typeof rec === "string" && CAMPAIGN_RE.test(rec))) || !["low", "medium", "high"].includes(String(p.severity));
    invented.push(...c.notFound);
    if (typeof rec === "string" && CAMPAIGN_RE.test(rec) && !ix.recalls.has(rec)) invented.push(rec);
    if (c.recall) covered.add(c.recall.group);
    const need = Math.min(3, c.familyTotal);
    steps.push({
      name: String(p.name), family: c.family, source: c.familySource, recall: c.recall?.campaign ?? null,
      cited: strs(p.odi).length, kept: c.shown.filter((s) => !s.addedByHost).length, offFamily: c.offFamily.length, notFound: c.notFound.length,
      shown: c.shown.length, need, topUps: c.topUps, hidden: c.status === "hidden", ok: c.status === "shown" && c.shown.length >= need && c.notFound.length === 0,
      shifted, partOverridden: c.partOverridden,
    });
  }
  const tally = (rows: { shown: unknown[]; offFamily: string[]; notFound: string[] }[]) => ({ kept: rows.reduce((s, x) => s + x.shown.length, 0), dropped: rows.reduce((s, x) => s + x.offFamily.length, 0) });
  const lampChecks = collect(r.root, "DashLamp").map((p) => checkLamp(ix, p.lamp, p.odi));
  const bandChecks = collect(r.root, "SymptomBand").map((p) => checkCited(ix, p.part, p.odi));
  const ruleChecks = collect(r.root, "WalkAwayRule").map((p) => checkCited(ix, p.part, p.evidence));
  for (const c of [...lampChecks, ...bandChecks, ...ruleChecks]) invented.push(...c.notFound);
  let hiddenRecallTags = 0;
  for (const p of collect(r.root, "RecallTag")) {
    const cmp = p.campaign;
    if (typeof cmp === "string") { if (!ix.recalls.has(cmp)) { hiddenRecallTags++; invented.push(cmp); } }
  }
  let hiddenLeverage = 0;
  for (const p of collect(r.root, "Leverage")) {
    const s = String(p.source ?? "");
    const real = CAMPAIGN_RE.test(s) ? ix.recalls.has(s) : ix.famOf.has(s);
    if (!real) { hiddenLeverage++; if (CAMPAIGN_RE.test(s) || ODI_RE.test(s)) invented.push(s); }
  }
  const thermal = collect(r.root, "CarThermal")[0];
  const bodyModel = thermal ? String(thermal.body ?? "") : null;
  const allowed = bodyOptions(ix.snap.car.vehicleType);
  const bodyShown = thermal ? (allowed.includes(bodyModel as Body) ? (bodyModel as Body) : allowed[0]) : null;
  return {
    parseErrors, steps, invented: [...new Set(invented)],
    recallGroups: [...new Set(ix.snap.recalls.map((x) => x.group))], coveredGroups: [...covered],
    bodyModel, bodyShown,
    lamps: { total: lampChecks.length, hidden: lampChecks.filter((c) => c.shown.length === 0).length, ...tally(lampChecks) },
    bands: { total: bandChecks.length, hidden: bandChecks.filter((c) => c.shown.length === 0).length, ...tally(bandChecks) },
    rules: { total: ruleChecks.length, labeled: ruleChecks.filter((c) => c.shown.length + c.recalls.length > 0).length, ...tally(ruleChecks) },
    hiddenRecallTags, hiddenLeverage,
  };
}

/** Per-car pass rule used by the recorder (R17) and as the per-car part of the eval gate. */
export function carPasses(a: Audit): { ok: boolean; why: string[] } {
  const why: string[] = [];
  if (a.parseErrors.length) why.push(`${a.parseErrors.length} parse errors`);
  if (a.invented.length) why.push(`invented: ${a.invented.join(", ")}`);
  const missing = a.recallGroups.filter((g) => !a.coveredGroups.includes(g));
  if (missing.length) why.push(`recall groups without a step: ${missing.join(", ")}`);
  const bad = a.steps.filter((s) => !s.ok);
  if (bad.length) why.push(`steps below the evidence rule: ${bad.map((s) => s.name).join(", ")}`);
  if (a.steps.some((s) => s.shifted)) why.push("argument shift");
  if (a.steps.length === 0) why.push("no inspection steps");
  return { ok: why.length === 0, why };
}
