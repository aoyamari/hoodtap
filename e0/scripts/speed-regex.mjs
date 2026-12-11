// Speed-extraction baseline (criterion c) and host pre-processing for the ghost drive.
// Frozen before the 50-narrative sample was drawn and labeled.
const NUM = "(\\d{1,3})";
const UNIT = "(?:mph|m\\.p\\.h\\.?|miles\\s+(?:per|an|a)\\s+hour|miles/hour|mi/hr|mi/h)";
const RANGE = new RegExp(`(?:between\\s+)?${NUM}\\s*(?:-|–|to|and)\\s*${NUM}\\s*${UNIT}`, "gi");
const SINGLE = new RegExp(`${NUM}\\s*\\+?\\s*${UNIT}`, "gi");
const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 150;
export function regexSpeeds(text) {
  const out = new Set();
  let rest = String(text ?? "");
  rest = rest.replace(RANGE, (_, a, b) => { [a, b].map(Number).filter(ok).forEach((n) => out.add(n)); return " "; });
  for (const m of rest.matchAll(SINGLE)) { const n = Number(m[1]); if (ok(n)) out.add(n); }
  return [...out].sort((x, y) => x - y);
}
