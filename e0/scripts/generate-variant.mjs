// Eng-review probe: same as generate.mjs, with REASONING=<low|none> sent as reasoning_effort and output in OUT.
// E0 (d)/(a)/(b): one streaming generate per car, first attempt only. Saves the raw completion,
// the host-sanitized program (code fences stripped, nothing else) and timings.
import { readdirSync, writeFileSync, existsSync } from "node:fs";
import { buildInput } from "./probe-input.mjs";
import { systemPrompt, systemPromptGrouped } from "./probe-prompt.mjs";
import { chat } from "./llm.mjs";
const GROUPED = process.env.PROMPT === "grouped";
const sys = GROUPED ? systemPromptGrouped() : systemPrompt();
const only = process.argv[2];
const OUT = process.env.OUT; const EXTRA = { reasoning_effort: process.env.REASONING };
if (!OUT || !process.env.REASONING) throw new Error("set OUT and REASONING");
const files = readdirSync("data").filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort().filter((f) => !only || f.startsWith(only));
const sanitize = (t) => { const m = t.match(/```[a-z-]*\n([\s\S]*?)```/); return { program: (m ? m[1] : t).trim(), fenced: !!m }; };
async function one(f) {
  const slug = f.replace(".json", "");
  if (existsSync(`${OUT}/${slug}.json`)) return console.log("skip", slug);
  const inp = buildInput(`data/${f}`, { grouped: GROUPED });
  try {
    const r = await chat({ messages: [{ role: "system", content: sys }, { role: "user", content: inp.user }], stream: true, max_tokens: 32000, temperature: 0.2, extra: EXTRA });
    const s = sanitize(r.text);
    writeFileSync(`${OUT}/${slug}.raw.txt`, r.text);
    writeFileSync(`${OUT}/${slug}.oui`, s.program);
    writeFileSync(`${OUT}/${slug}.json`, JSON.stringify({ slug, car: inp.car, model: r.model, usage: r.usage, finish: r.finish, firstTokenMs: r.firstTokenMs, ms: r.ms, reasoningChars: r.reasoningChars, chars: r.text.length, fenced: s.fenced }, null, 1));
    console.log("done", slug, r.ms + "ms", "first", r.firstTokenMs, "chars", r.text.length, "finish", r.finish, "cost", r.usage?.cost);
  } catch (e) { console.log("FAIL", slug, String(e.message).slice(0, 200)); writeFileSync(`${OUT}/${slug}.error.txt`, String(e.stack)); }
}
const queue = [...files]; const N = Number(process.env.CONC || 4);
await Promise.all(Array.from({ length: N }, async () => { while (queue.length) await one(queue.shift()); }));
console.log("ALL DONE");
