// Eng-review probe scorer. Applies the PROPOSED host validator (exists + same component family)
// and the amended (b) rule the builder approved on 11 Dec: a step needs >=3 real, same-family ODIs,
// or all of them when NHTSA has fewer than 3 for that family; 0 invented numbers.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createParser } from "@openuidev/lang-core";
const V2 = process.env.HOODTAP_LIB === "v2";
const { library } = await import(V2 ? "../harness/lib-v2.mjs" : "../harness/lib.mjs");
import { complaintFamilies, family, recallGroup } from "./families.mjs";
const dir = process.argv[2] || "gen";
const schema = library.toJSONSchema();
const lit = (n) => (n == null || typeof n !== "object" ? n : Array.isArray(n) ? n.map(lit) : n.k === "Str" || n.k === "Num" || n.k === "Bool" ? n.v : n.k === "Null" ? null : n.k === "Arr" ? n.els.map(lit) : n.k ? { dynamic: n.k } : n);
function collect(root, want) {
  const out = new Map(), seen = new Set();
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
const T = { partMatchesMajority: 0, partKnown: 0, argShift: 0, cars: 0, steps: 0, bStrict: 0, bAmended: 0, invented: 0, cited: 0, keptOdi: 0, droppedOdi: 0, groups: 0, covered: 0, recallSteps: 0, recallZeroKept: 0, nonRecallDropped: 0, parseErr: 0 };
const per = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".oui")).sort()) {
  const slug = f.replace(".oui", ""); T.cars++;
  const d = JSON.parse(readFileSync(`data/${slug}.json`));
  const r = createParser(schema, "App").parse(readFileSync(`${dir}/${f}`, "utf8"));
  if ((r.meta?.errors ?? []).some((e) => e.severity !== "warning")) T.parseErr++;
  const fams = new Map(d.complaints.map((c) => [String(c.odiNumber), complaintFamilies(c.components)]));
  const avail = new Map(); for (const s of fams.values()) for (const x of s) avail.set(x, (avail.get(x) ?? 0) + 1);
  const recallOf = new Map(d.recalls.map((x) => [x.NHTSACampaignNumber, recallGroup(x.Component)]));
  const groups = [...new Set(recallOf.values())]; T.groups += groups.length;
  const covered = new Set(), rows = [];
  for (const p of collect(r.root, "InspectionStep")) {
    T.steps++;
    const odi = (Array.isArray(p.odi) ? p.odi : []).map(String);
    const real = odi.filter((o) => fams.has(o));
    T.cited += odi.length; T.invented += odi.length - real.length;
    const rec0 = p.recall == null || p.recall === "" ? null : p.recall;
    // A recall slot holding something that is not a campaign number, or a severity outside the enum, means positional args shifted.
    const shifted = (rec0 != null && !(typeof rec0 === "string" && /^\d{2}[VETC][0-9A-Z]{6}$/.test(rec0))) || !["low", "medium", "high"].includes(p.severity);
    if (shifted) T.argShift++;
    const rec = typeof rec0 === "string" && /^\d{2}[VETC][0-9A-Z]{6}$/.test(rec0) ? rec0 : null;
    if (rec && !recallOf.has(rec)) T.invented++;
    let F;
    if (rec && recallOf.has(rec)) F = family(recallOf.get(rec));
    else { const c = new Map(); for (const o of real) for (const x of fams.get(o)) c.set(x, (c.get(x) ?? 0) + 1); F = [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      // v2: a declared part that is a real family of this car overrides the majority vote
      if (V2 && typeof p.part === "string" && avail.has(p.part)) { T.partKnown++; if (p.part === F) T.partMatchesMajority++; F = p.part; } }
    const kept = real.filter((o) => F && fams.get(o).has(F));
    T.keptOdi += kept.length; T.droppedOdi += real.length - kept.length;
    const need = Math.min(3, F ? avail.get(F) ?? 0 : 3);
    const strict = real.length >= 3 && real.length === odi.length;
    const amended = kept.length >= need && real.length === odi.length;
    if (strict) T.bStrict++; if (amended) T.bAmended++;
    if (rec && recallOf.has(rec)) { T.recallSteps++; covered.add(recallOf.get(rec)); if (kept.length === 0) T.recallZeroKept++; }
    else if (kept.length === 0) T.nonRecallDropped++;
    rows.push({ name: p.name, recall: rec, family: F, cited: odi.length, real: real.length, kept: kept.length, need, amended });
  }
  // invented numbers outside steps
  for (const [comp, key] of [["DashLamp", "odi"], ["SymptomBand", "odi"], ["WalkAwayRule", "evidence"]]) for (const p of collect(r.root, comp)) for (const x of Array.isArray(p[key]) ? p[key] : []) { const s = String(x); if (/^\d{2}[VETC][0-9A-Z]{6}$/.test(s) ? !recallOf.has(s) : /^\d{7,9}$/.test(s) && !fams.has(s)) T.invented++; }
  for (const p of collect(r.root, "RecallTag")) if (typeof p.campaign === "string" && !recallOf.has(p.campaign)) T.invented++;
  T.covered += groups.filter((g) => covered.has(g)).length;
  per[slug] = { steps: rows.length, amendedOk: rows.filter((x) => x.amended).length, cov: `${groups.filter((g) => covered.has(g)).length}/${groups.length}`, failing: rows.filter((x) => !x.amended) };
}
const pct = (a, b) => +(a / Math.max(1, b)).toFixed(3);
const summary = { dir, cars: T.cars, a_coverage: `${T.covered}/${T.groups} = ${pct(T.covered, T.groups)}`, b_strict: `${T.bStrict}/${T.steps} = ${pct(T.bStrict, T.steps)}`, b_amended: `${T.bAmended}/${T.steps} = ${pct(T.bAmended, T.steps)}`,
  invented: T.invented, cited: T.cited, family_kept: `${T.keptOdi}/${T.keptOdi + T.droppedOdi} = ${pct(T.keptOdi, T.keptOdi + T.droppedOdi)}`, recallStepsWithZeroOwnerEvidence: `${T.recallZeroKept}/${T.recallSteps}`, nonRecallStepsDropped: T.nonRecallDropped, argShiftedSteps: T.argShift, nonRecallPartKnown: T.partKnown, nonRecallPartEqualsMajority: T.partMatchesMajority, parseErrPrograms: T.parseErr };
writeFileSync(`${dir}/_score2.json`, JSON.stringify({ summary, per }, null, 1));
console.log(JSON.stringify(summary));
for (const [s, p] of Object.entries(per)) if (p.failing.length) console.log("  ", s, JSON.stringify(p.failing.map((x) => `${x.name}:${x.kept}/${x.need}${x.recall ? " " + x.recall : ""}`)));
