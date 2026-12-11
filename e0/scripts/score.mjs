// Scores (a) recall coverage and (b) ODI citations from each generated program's parse tree,
// plus parser diagnostics. Definitions: PREREGISTRATION.md.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createParser } from "@openuidev/lang-core";
import { library } from "../harness/lib.mjs";
import { complaintFamilies, family, recallGroup } from "./families.mjs";
const dir = process.argv[2] || "gen";
const schema = library.toJSONSchema();
const lit = (n) => {
  if (n == null) return n;
  if (typeof n !== "object") return n;
  if (Array.isArray(n)) return n.map(lit);
  if (n.k === "Str" || n.k === "Num" || n.k === "Bool") return n.v;
  if (n.k === "Null") return null;
  if (n.k === "Arr") return n.els.map(lit);
  if (n.k) return { dynamic: n.k };
  return n;
};
// Collects every component call named `want`, whether resolved (element) or inside a ternary (Comp).
function collect(root, want) {
  const out = new Map();
  const seen = new Set();
  const walk = (n) => {
    if (!n || typeof n !== "object" || seen.has(n)) return; seen.add(n);
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.type === "element" && n.typeName === want) out.set(n.statementId ?? n.componentId ?? out.size, n.props);
    if (n.k === "Comp" && n.name === want && n.mappedProps) out.set(n.componentId ?? out.size, Object.fromEntries(Object.entries(n.mappedProps).map(([k, v]) => [k, lit(v)])));
    for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
  };
  walk(root);
  return [...out.values()];
}
const files = readdirSync(dir).filter((f) => f.endsWith(".oui")).sort();
const per = {};
let gTotal = 0, gCovered = 0, steps = 0, stepsOk = 0, cites = 0, fakeOdi = 0, fakeRecall = 0, recallSteps = 0, recallConsistent = 0, otherSteps = 0, otherCoherent = 0;
for (const f of files) {
  const slug = f.replace(".oui", "");
  const d = JSON.parse(readFileSync(`data/${slug}.json`));
  const src = readFileSync(`${dir}/${f}`, "utf8");
  const r = createParser(schema, "App").parse(src);
  const odiFam = new Map(d.complaints.map((c) => [String(c.odiNumber), complaintFamilies(c.components)]));
  const recallOf = new Map(d.recalls.map((x) => [x.NHTSACampaignNumber, recallGroup(x.Component)]));
  const groups = [...new Set(d.recalls.map((x) => recallGroup(x.Component)))];
  const S = collect(r.root, "InspectionStep");
  const covered = new Set();
  const stepRows = S.map((p) => {
    const odi = Array.isArray(p.odi) ? p.odi.map(String) : [];
    const real = odi.filter((o) => odiFam.has(o));
    const fake = odi.filter((o) => !odiFam.has(o));
    const rec = p.recall == null || p.recall === "" ? null : String(p.recall);
    const recOk = rec ? recallOf.has(rec) : null;
    if (rec && recOk) covered.add(recallOf.get(rec));
    const common = real.length ? [...real.map((o) => odiFam.get(o)).reduce((a, b) => new Set([...a].filter((x) => b.has(x))))] : [];
    const consistent = rec && recOk ? real.length > 0 && real.every((o) => odiFam.get(o).has(family(recallOf.get(rec)))) : common.length > 0;
    return { name: p.name, title: p.title, zone: p.zone, recall: rec, recallReal: recOk, odi, realOdi: real.length, fakeOdi: fake, ok: real.length >= 3 && fake.length === 0, consistent };
  });
  for (const s of stepRows) {
    steps++; if (s.ok) stepsOk++; cites += s.odi.length; fakeOdi += s.fakeOdi.length; if (s.recall && !s.recallReal) fakeRecall++;
    if (s.recall && s.recallReal) { recallSteps++; if (s.consistent) recallConsistent++; } else { otherSteps++; if (s.consistent) otherCoherent++; }
  }
  // Numbers cited anywhere else (lamps, bands, leverage, rules, recall tags) are checked for invention too.
  const elsewhere = [];
  for (const [comp, key] of [["DashLamp", "odi"], ["SymptomBand", "odi"], ["WalkAwayRule", "evidence"]]) for (const p of collect(r.root, comp)) for (const x of Array.isArray(p[key]) ? p[key] : []) elsewhere.push(String(x));
  for (const p of collect(r.root, "Leverage")) elsewhere.push(String(p.source ?? ""));
  for (const p of collect(r.root, "RecallTag")) elsewhere.push(String(p.campaign ?? ""));
  const isRecallNo = (x) => /^\d{2}V\d{6}$/.test(x);
  const invented = elsewhere.filter((x) => x && (isRecallNo(x) ? !recallOf.has(x) : /^\d{7,9}$/.test(x) ? !odiFam.has(x) : false));
  gTotal += groups.length; gCovered += [...covered].filter((g) => groups.includes(g)).length;
  per[slug] = {
    parse: { errors: (r.meta?.errors ?? []).filter((e) => e.severity !== "warning").map((e) => `${e.code}@${e.statementId ?? "-"}: ${String(e.message).slice(0, 120)}`), warnings: (r.meta?.errors ?? []).filter((e) => e.severity === "warning").length, unresolved: r.meta?.unresolved ?? [], orphaned: r.meta?.orphaned ?? [], statements: r.meta?.statementCount, incomplete: r.meta?.incomplete },
    groups, covered: [...covered], uncovered: groups.filter((g) => !covered.has(g)), coverage: groups.length ? covered.size / groups.length : 1,
    steps: stepRows.length, stepsOk: stepRows.filter((s) => s.ok).length, badSteps: stepRows.filter((s) => !s.ok), inventedElsewhere: invented, citedElsewhere: elsewhere.length,
    inlineQuery: /\(\s*Query\(|,\s*Query\(/.test(src.split("\n").filter((l) => !/^\s*\w+\s*=\s*Query\(/.test(l)).join("\n")),
  };
}
const summary = {
  cars: files.length,
  a_micro: +(gCovered / gTotal).toFixed(3), a_groups: `${gCovered}/${gTotal}`,
  a_macro: +(Object.values(per).reduce((s, p) => s + p.coverage, 0) / files.length).toFixed(3),
  b_stepsOk: `${stepsOk}/${steps}`, b_rate: +(stepsOk / steps).toFixed(3), citations: cites, inventedOdiInSteps: fakeOdi, inventedRecallInSteps: fakeRecall,
  inventedElsewhere: Object.values(per).reduce((s, p) => s + p.inventedElsewhere.length, 0), citedElsewhere: Object.values(per).reduce((s, p) => s + p.citedElsewhere, 0),
  consistency_recallSteps: `${recallConsistent}/${recallSteps}`, coherence_otherSteps: `${otherCoherent}/${otherSteps}`,
  parseErrorPrograms: Object.values(per).filter((p) => p.parse.errors.length).length, inlineQueryPrograms: Object.values(per).filter((p) => p.inlineQuery).length,
};
writeFileSync(`${dir}/_score.json`, JSON.stringify({ summary, per }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const [s, p] of Object.entries(per)) console.log(s.padEnd(30), "cov", `${p.covered.length}/${p.groups.length}`, "steps", `${p.stepsOk}/${p.steps}`, "uncovered", JSON.stringify(p.uncovered), "parseErr", p.parse.errors.length, "unres", p.parse.unresolved.length, "orph", p.parse.orphaned.length, "invented", p.inventedElsewhere.length);
