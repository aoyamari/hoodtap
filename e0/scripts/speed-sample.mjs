// Draws the 50-narrative speed sample exactly as pre-registered (seed 20261211).
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const NUMBER = /\d+\s*(mph|miles per hour)/i;
const WORDS = /highway speed|freeway speed|interstate speed|low speed|high speed|at speed|accelerat/i;
let seed = 20261211;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const all = [];
for (const f of readdirSync("data").filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort())
  for (const c of JSON.parse(readFileSync("data/" + f)).complaints) all.push({ car: f.replace(".json", ""), odi: String(c.odiNumber), text: String(c.summary ?? "") });
const uniq = [...new Map(all.map((x) => [x.odi, x])).values()].sort((a, b) => a.odi.localeCompare(b.odi));
const withNum = shuffle(uniq.filter((x) => NUMBER.test(x.text))).slice(0, 35);
const words = shuffle(uniq.filter((x) => !NUMBER.test(x.text) && WORDS.test(x.text))).slice(0, 15);
const sample = [...withNum, ...words].map((x, i) => ({ id: "n" + String(i + 1).padStart(2, "0"), stratum: i < 35 ? "number" : "words", ...x }));
writeFileSync("speed/sample.json", JSON.stringify(sample, null, 1));
console.log("pool", uniq.length, "number-stratum", uniq.filter((x) => NUMBER.test(x.text)).length, "words-stratum", uniq.filter((x) => !NUMBER.test(x.text) && WORDS.test(x.text)).length, "drawn", sample.length);
