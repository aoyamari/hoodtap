// Fetches NHTSA complaints + recalls for every target. Falls back to the NHTSA model list
// only when the listed name returns 0 complaints (pre-registered rule), and logs it.
import { writeFileSync, existsSync } from "node:fs";
import { TARGETS, RESERVES, slug } from "./targets.mjs";
const API = "https://api.nhtsa.gov";
const get = async (path) => {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(API + path, { headers: { accept: "application/json" } });
    if (r.ok) return r.json();
    // NHTSA answers 400 with an empty result list for a model name it does not know.
    if (r.status === 400) { const b = await r.json().catch(() => null); if (b && Array.isArray(b.results)) return b; }
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error("fetch failed " + path);
};
const q = (t) => `make=${encodeURIComponent(t.make)}&model=${encodeURIComponent(t.model)}&modelYear=${t.year}`;
const log = [];
async function load(t) {
  const cached = `data/${slug(t)}.json`;
  if (existsSync(cached)) return JSON.parse((await import("node:fs")).readFileSync(cached, "utf8"));
  let model = t.model, c = await get(`/complaints/complaintsByVehicle?${q(t)}`);
  if (!c.results?.length) {
    const list = await get(`/products/vehicle/models?modelYear=${t.year}&make=${encodeURIComponent(t.make)}&issueType=c`);
    const names = (list.results ?? []).map((x) => x.model);
    const pick = names.find((n) => n.toUpperCase() === t.model) ?? names.find((n) => n.toUpperCase().startsWith(t.model)) ?? names.find((n) => n.toUpperCase().includes(t.model.split(" ")[0]));
    log.push({ target: slug(t), event: "name-fallback", candidates: names.filter((n) => n.toUpperCase().includes(t.model.split(" ")[0])), pick: pick ?? null });
    if (pick) { model = pick; c = await get(`/complaints/complaintsByVehicle?${q({ ...t, model })}`); }
  }
  const r = await get(`/recalls/recallsByVehicle?${q({ ...t, model })}`);
  return { ...t, nhtsaModel: model, complaints: c.results ?? [], recalls: r.results ?? [] };
}
const used = [];
const queue = [...TARGETS];
const reserves = [...RESERVES];
while (used.length < 20 && queue.length) {
  const t = queue.shift();
  const d = await load(t);
  const ok = d.complaints.length > 0 && d.recalls.length > 0;
  log.push({ target: slug(t), nhtsaModel: d.nhtsaModel, renamed: d.nhtsaModel !== t.model, complaints: d.complaints.length, recalls: d.recalls.length, included: ok });
  if (ok) { writeFileSync(`data/${slug(t)}.json`, JSON.stringify(d)); used.push(slug(t)); }
  else if (reserves.length) { const r = reserves.shift(); log.push({ event: "reserve-used", replaces: slug(t), with: slug(r) }); queue.push(r); }
}
writeFileSync("data/_fetch-log.json", JSON.stringify({ at: new Date().toISOString(), used, log }, null, 1));
for (const l of log) console.log(JSON.stringify(l));
console.log("USED", used.length);
