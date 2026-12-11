#!/usr/bin/env tsx
// Re-run render-check against run-3 stored programs (no model calls).
// Usage: npx tsx scripts/recheck-walkaway.ts
import { readFileSync, readdirSync } from "node:fs";
import { buildIndex, toSnapshot, type Snapshot } from "../src/domain/evidence";
import { RenderChecker, type RenderResult } from "./lib/render-check";

const ROOT = new URL("../", import.meta.url).pathname;
const RUN = "eval/runs/2026-12-11T17-57-25-818Z";
const carList = readdirSync(`${ROOT}${RUN}`).filter((f) => f.endsWith(".oui")).map((f) => f.replace(".oui", ""));
const vpic: Record<string, { vehicleType: Snapshot["car"]["vehicleType"] }> = JSON.parse(readFileSync(`${ROOT}eval/vpic-e0.json`, "utf8"));

const results: { slug: string; walk: boolean | null; nSteps: number; error?: string }[] = [];

const rc = new RenderChecker();
await rc.start();
try {
  for (const slug of carList.sort()) {
    const d = JSON.parse(readFileSync(`${ROOT}e0/data/${slug}.json`, "utf8"));
    const snap = toSnapshot(d, { year: d.year, make: d.make, model: d.nhtsaModel, vehicleType: vpic[slug].vehicleType }, d.fetchedAt ?? "2026-12-11T00:00:00Z");
    const program = readFileSync(`${ROOT}${RUN}/${slug}.oui`, "utf8");
    try {
      const r = await rc.check(program, snap);
      results.push({ slug, walk: r.walkTriggeredAfterFail, nSteps: r.views.outside?.steps ?? 0 + (r.views.inside?.steps ?? 0) });
      process.stdout.write(r.walkTriggeredAfterFail ? "✓" : "✗");
    } catch (e) {
      results.push({ slug, walk: null, nSteps: 0, error: (e as Error).message.slice(0, 120) });
      process.stdout.write("E");
    }
  }
} finally {
  await rc.stop();
}

console.log("\n");
const triggered = results.filter((r) => r.walk === true).length;
const notTriggered = results.filter((r) => r.walk === false);
console.log(`WalkAway triggered: ${triggered}/${results.length}`);
if (notTriggered.length) {
  console.log(`NOT triggered (${notTriggered.length}):`);
  for (const r of notTriggered) console.log(`  ${r.slug}`);
}
const errors = results.filter((r) => r.error);
if (errors.length) {
  console.log(`Errors (${errors.length}):`);
  for (const r of errors) console.log(`  ${r.slug}: ${r.error}`);
}
process.exit(triggered < results.length ? 1 : 0);