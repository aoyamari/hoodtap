// Records the bundled presets (R13, R17): fresh NHTSA + vPIC data, the same generate pipeline as
// live, the first take that passes the per-car check (renders, 0 invented numbers, every recall
// group covered, every step meets the evidence rule). Every take is logged to presets/takes.jsonl.
// Refuses to run unless the last eval run passed on the current pipeline (R16).
//
//   set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a; npm run presets
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildIndex, buildPayload, compactSnapshot, payloadOdis } from "../src/domain/evidence";
import { fetchCarSnapshot } from "../src/domain/nhtsa";
import { PIPELINE_VERSION } from "../src/app/pipeline";
import { PRESETS, type PresetFile } from "../src/app/presets";
import { auditProgram, carPasses } from "./lib/audit";
import { generate, requireModelEnv } from "./lib/generate";
import { RenderChecker } from "./lib/render-check";

const ROOT = new URL("../", import.meta.url).pathname;
const MAX_TAKES = 3;
const only = process.argv.slice(2).find((a) => a.startsWith("--only="))?.split("=")[1];

function lastEvalPassed(): boolean {
  let lines: string[] = [];
  try { lines = readFileSync(`${ROOT}eval/runs.jsonl`, "utf8").trim().split("\n").filter(Boolean); } catch { /* none */ }
  const full = lines.map((l) => JSON.parse(l)).filter((r) => !r.only);
  const last = full.at(-1);
  return !!last && last.pass === true && last.pipeline === PIPELINE_VERSION;
}

async function main() {
  requireModelEnv();
  if (!lastEvalPassed()) {
    console.error(`The last full eval run did not pass on pipeline ${PIPELINE_VERSION}. Run \`npm run eval\` until it passes, then record.`);
    process.exit(1);
  }
  mkdirSync(`${ROOT}public/presets`, { recursive: true });
  mkdirSync(`${ROOT}presets/takes`, { recursive: true });
  const rc = new RenderChecker();
  await rc.start();
  let failed = 0;
  try {
    for (const p of PRESETS.filter((x) => !only || x.slug === only)) {
      const snap = await fetchCarSnapshot({ year: p.year, make: p.make, model: p.model });
      const ix = buildIndex(snap);
      const payload = buildPayload(ix);
      console.log(`${p.slug}: ${snap.totals.complaints} complaints, ${snap.recalls.length} recalls, vPIC ${snap.car.vehicleType.join("+")}`);
      let done = false;
      for (let take = 1; take <= MAX_TAKES && !done; take++) {
        const at = new Date().toISOString();
        try {
          const g = await generate(payload);
          writeFileSync(`${ROOT}presets/takes/${p.slug}-${at.replace(/[:.]/g, "-")}.oui`, g.program);
          const audit = auditProgram(g.program, ix);
          const verdict = carPasses(audit);
          const render = await rc.check(g.program, snap);
          const ok = verdict.ok && render.ok;
          const cost = Number((g.usage as { cost?: number } | null)?.cost ?? NaN) || null;
          appendFileSync(`${ROOT}presets/takes.jsonl`, JSON.stringify({ slug: p.slug, take, at, pipeline: PIPELINE_VERSION, ok, why: [...verdict.why, ...render.why], ms: g.ms, firstTokenMs: g.firstTokenMs, finish: g.finish, cost, steps: audit.steps.length, topUps: audit.steps.reduce((s, x) => s + x.topUps, 0) }) + "\n");
          console.log(`  take ${take}: ${ok ? "PASS" : "fail: " + [...verdict.why, ...render.why].join("; ")} (${g.ms} ms)`);
          if (!ok) continue;
          const keep = payloadOdis(payload);
          const file: PresetFile = {
            version: 1, slug: p.slug, pipeline: PIPELINE_VERSION, recordedAt: snap.fetchedAt, model: g.model,
            program: g.program, snapshot: compactSnapshot(snap, keep),
            take: { firstTokenMs: g.firstTokenMs, ms: g.ms, finish: g.finish, cost },
          };
          writeFileSync(`${ROOT}public/presets/${p.slug}.json`, JSON.stringify(file));
          done = true;
        } catch (e) {
          appendFileSync(`${ROOT}presets/takes.jsonl`, JSON.stringify({ slug: p.slug, take, at, pipeline: PIPELINE_VERSION, ok: false, why: [(e as Error).message.slice(0, 200)] }) + "\n");
          console.log(`  take ${take}: error ${(e as Error).message.slice(0, 200)}`);
        }
      }
      if (!done) failed++;
    }
  } finally {
    await rc.stop();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error((e as Error).message); process.exit(2); });
