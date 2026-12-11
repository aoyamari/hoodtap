// Host-side, deterministic, no model: aggregates one car's NHTSA data and picks the narratives
// the model may cite. Output is the user message for the single generate call.
import { readFileSync } from "node:fs";
import { complaintFamilies, family, recallGroup } from "./families.mjs";
import { regexSpeeds } from "./speed-regex.mjs";
const cut = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
export function buildInput(file, opts = {}) {
  const d = JSON.parse(readFileSync(file));
  const C = d.complaints.map((c) => ({ odi: String(c.odiNumber), comps: String(c.components ?? ""), fams: complaintFamilies(c.components), crash: !!c.crash, fire: !!c.fire,
    inj: c.numberOfInjuries ?? 0, mph: regexSpeeds(c.summary), text: String(c.summary ?? "") }));
  const famCount = new Map();
  for (const c of C) for (const f of c.fams) famCount.set(f, (famCount.get(f) ?? 0) + 1);
  const topFams = [...famCount].filter(([f]) => f !== "UNKNOWN OR OTHER").sort((a, b) => b[1] - a[1]);
  const recalls = d.recalls.map((r) => ({ campaign: r.NHTSACampaignNumber, group: recallGroup(r.Component), component: r.Component, summary: r.Summary, consequence: r.Consequence, remedy: r.Remedy, parkIt: r.parkIt, parkOutSide: r.parkOutSide }));
  const groups = [...new Set(recalls.map((r) => r.group))];
  const rank = (c) => (c.crash || c.fire ? 2 : 0) + (c.mph.length ? 1 : 0) + (c.text.length > 150 ? 1 : 0);
  const order = (a, b) => rank(b) - rank(a) || b.odi.localeCompare(a.odi);
  const picked = new Map();
  const take = (list, n) => { let k = 0; for (const c of list) { if (k >= n) break; if (!picked.has(c.odi)) { picked.set(c.odi, c); k++; } } };
  let groupsOut = null;
  if (opts.grouped) {
    // Evidence groups: one per component family (recall families first, then top complaint families).
    const famList = [...new Set([...groups.map((g) => family(g)), ...topFams.slice(0, 6).map(([f]) => f)])];
    groupsOut = famList.map((f, i) => {
      const members = C.filter((c) => c.fams.has(f)).sort(order).slice(0, 5);
      for (const c of members) picked.set(c.odi, c);
      return { id: "G" + (i + 1), family: f, total: famCount.get(f) ?? 0, recalls: recalls.filter((r) => family(r.group) === f).map((r) => r.campaign), members };
    });
  } else {
    for (const g of groups) take(C.filter((c) => c.fams.has(family(g))).sort(order), 4);
    for (const [f] of topFams.slice(0, 6)) take(C.filter((c) => c.fams.has(f)).sort(order), 4);
    take(C.filter((c) => c.mph.length).sort(order), 8);
  }
  const speedPool = C.filter((c) => c.mph.length && !picked.has(c.odi)).sort(order).slice(0, opts.grouped ? 8 : 0);
  const sample = [...picked.values(), ...speedPool].slice(0, opts.grouped ? 80 : 48);
  const total = C.length, speedCount = C.filter((c) => c.mph.length).length;
  const car = `${d.year} ${d.make} ${d.nhtsaModel}`;
  const lines = [
    `CAR: ${car} (US market) · body: ${d.body}`,
    `TOTALS: complaints ${total} · crashes ${C.filter((c) => c.crash).length} · fires ${C.filter((c) => c.fire).length} · injuries ${C.reduce((s, c) => s + c.inj, 0)} · narratives stating a speed ${speedCount}`,
    `COMPONENT SHARE (NHTSA component family | complaints | share of complaints):`,
    ...topFams.slice(0, 10).map(([f, n]) => `- ${f} | ${n} | ${(n / total).toFixed(2)}`),
    `RECALLS (campaign | group | component | summary | consequence):`,
    ...recalls.map((r) => `- ${r.campaign} | ${r.group} | ${r.component} | ${cut(r.summary, 260)} | ${cut(r.consequence, 160)}`),
    `RECALL GROUPS (each needs at least one InspectionStep whose recall is one of its campaigns): ${groups.join(" ; ")}`,
    ...(groupsOut ? [
      `EVIDENCE GROUPS (ODI | components | crash/fire | mph stated | excerpt). A step cites ODI numbers only from the one group whose family matches the step:`,
      ...groupsOut.flatMap((g) => [`[${g.id}] family ${g.family} · ${g.total} owner complaints in NHTSA · recalls in this family: ${g.recalls.join(", ") || "none"}${g.members.length < 3 ? ` · only ${g.members.length} listed: cite all of them, never borrow from another group` : ""}`,
        ...g.members.map((c) => `  - ${c.odi} | ${c.comps} | ${c.crash ? "crash" : ""}${c.fire ? " fire" : ""} | ${c.mph.join("-") || "-"} | ${cut(c.text, 300)}`)]),
      `SPEED COMPLAINTS (for the drive phase only):`,
      ...speedPool.map((c) => `  - ${c.odi} | ${c.comps} | ${c.mph.join("-")} | ${cut(c.text, 220)}`),
    ] : [
      `COMPLAINTS YOU MAY CITE (ODI | components | crash/fire | mph stated | excerpt):`,
      ...sample.map((c) => `- ${c.odi} | ${c.comps} | ${c.crash ? "crash" : ""}${c.fire ? " fire" : ""} | ${c.mph.join("-") || "-"} | ${cut(c.text, 300)}`),
    ]),
  ];
  return { car, body: d.body, user: lines.join("\n"), groups, recalls, complaints: C, sampleOdis: sample.map((c) => c.odi) };
}
