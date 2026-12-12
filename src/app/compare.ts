// Pure local comparison helpers for Garage Compare (0 LLM calls).
import type { Snapshot } from "../domain/evidence";
import type { GarageEntry } from "./garage";

/**
 * Evaluates whether WalkAwayStamp is triggered for a saved program + state snapshot.
 * Parses `WalkAwayStamp(<expr>, ...)` and checks any `$sN == "fail"` variables referenced in `<expr>`.
 */
export function evalWalkAway(program: string | undefined, state: Record<string, unknown>): boolean {
  if (!program) return false;
  const m = program.match(/WalkAwayStamp\s*\(([^,\n]+)/);
  if (!m) return false;
  const expr = m[1];
  const vars = [...expr.matchAll(/(\$s\d+)\s*==\s*["']fail["']/g)].map((x) => x[1]);
  return vars.some((v) => state[v] === "fail");
}

export type CompareRow = {
  entry: GarageEntry;
  complaints: number | null;
  recalls: number | null;
  crashes: number | null;
  fires: number | null;
  fails: number;
  passes: number;
  walkAway: boolean;
  asking: number;
  offer: number | null;
};

export function summarizeForCompare(entry: GarageEntry, snapshot?: Snapshot, program?: string): CompareRow {
  const s = entry.state ?? {};
  let fails = 0;
  let passes = 0;
  for (const [k, v] of Object.entries(s)) {
    if (!/^\$s\d+$/.test(k)) continue;
    if (v === "fail") fails++;
    else if (v === "pass") passes++;
  }
  const askingRaw = Number(s.$asking ?? 0);
  const asking = Number.isFinite(askingRaw) && askingRaw > 0 ? Math.round(askingRaw) : 0;
  const cutsTotal = Object.values(entry.cuts ?? {}).reduce((acc, n) => acc + (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0), 0);
  const offer = asking > 0 ? Math.max(0, Math.round(asking - cutsTotal)) : null;
  const snap = snapshot ?? entry.snapshot;
  const prog = program ?? entry.program;
  return {
    entry,
    complaints: snap ? snap.totals.complaints : null,
    recalls: snap ? snap.recalls.length : null,
    crashes: snap ? snap.totals.crashes : null,
    fires: snap ? snap.totals.fires : null,
    fails,
    passes,
    walkAway: evalWalkAway(prog, s),
    asking,
    offer,
  };
}
