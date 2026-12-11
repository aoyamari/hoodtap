// Runs the frozen regex and the frozen model prompt on the labeled sample and scores both.
import { readFileSync, writeFileSync } from "node:fs";
import { regexSpeeds } from "./speed-regex.mjs";
import { chat, MODEL } from "./llm.mjs";
const sample = JSON.parse(readFileSync("speed/sample.json"));
const { labels } = JSON.parse(readFileSync("speed/labels-claude.json"));
const sys = readFileSync("speed/model-prompt.txt", "utf8");
const user = sample.map((x) => `### ${x.id}\n${x.text}`).join("\n\n");
const res = await chat({ messages: [{ role: "system", content: sys }, { role: "user", content: user }], json: true, temperature: 0, max_tokens: 24000 });
let parsed; try { parsed = JSON.parse(res.text.replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch (e) { parsed = { results: [] }; console.log("JSON parse failed", res.text.slice(0, 200)); }
const model = Object.fromEntries((parsed.results ?? []).map((r) => [String(r.id), (r.mph ?? []).map(Number).filter(Number.isFinite)]));
const regex = Object.fromEntries(sample.map((x) => [x.id, regexSpeeds(x.text)]));
const score = (pred, ids) => {
  let tp = 0, fp = 0, fn = 0, exact = 0;
  for (const id of ids) { const g = new Set(labels[id]), p = new Set(pred[id] ?? []);
    for (const v of p) g.has(v) ? tp++ : fp++; for (const v of g) if (!p.has(v)) fn++;
    if (g.size === p.size && [...g].every((v) => p.has(v))) exact++; }
  const P = tp / Math.max(1, tp + fp), R = tp / Math.max(1, tp + fn);
  return { tp, fp, fn, precision: +P.toFixed(3), recall: +R.toFixed(3), f1: +(2 * P * R / Math.max(1e-9, P + R)).toFixed(3), exact, n: ids.length };
};
const ids = sample.map((x) => x.id), num = ids.filter((_, i) => i < 35), words = ids.filter((_, i) => i >= 35);
const out = { model: res.model ?? MODEL, usage: res.usage, ms: res.ms, missingIds: ids.filter((id) => !(id in model)),
  regex: { all: score(regex, ids), number: score(regex, num), words: score(regex, words) },
  model_: { all: score(model, ids), number: score(model, num), words: score(model, words) },
  disagreements: ids.filter((id) => JSON.stringify([...(regex[id])].sort()) !== JSON.stringify([...(model[id] ?? [])].sort((a, b) => a - b)) || JSON.stringify(labels[id]) !== JSON.stringify([...(model[id] ?? [])].sort((a, b) => a - b))).map((id) => ({ id, gold: labels[id], regex: regex[id], model: model[id] ?? null })) };
writeFileSync("speed/result.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ model: out.model, usage: out.usage, ms: out.ms, missing: out.missingIds, regex: out.regex.all, model_: out.model_.all }, null, 1));
for (const d of out.disagreements) console.log(JSON.stringify(d));
