// Eval gate (R16): the 20 E0 cars through the product pipeline (payload → /api/generate core →
// stream → host checks → headless render). Every run is appended to eval/runs.jsonl; programs are
// kept in eval/runs/<id>/ for audit. Exit code 1 when any threshold fails.
//
// Load the key first, without printing it:
//   set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a; npm run eval
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildIndex, buildPayload, toSnapshot, type Snapshot } from "../src/domain/evidence";
import { renderUserMessage } from "../src/domain/request";
import { PROMPT_HASH } from "../src/generated/system-prompt";
import { PIPELINE_VERSION } from "../src/app/pipeline";
import { auditProgram, carPasses, type Audit } from "./lib/audit";
import { generate, requireModelEnv } from "./lib/generate";
import { RenderChecker, type RenderResult } from "./lib/render-check";

const ROOT = new URL("../", import.meta.url).pathname;
const args = process.argv.slice(2);
const concurrency = Number(args.find((a) => a.startsWith("--concurrency="))?.split("=")[1] ?? 3);
const only = args.find((a) => a.startsWith("--only="))?.split("=")[1];

export const GATE = { render: 20, invented: 0, coverage: 0.95, amended: 1, argShift: 0, body: 19, firstTokenP95Ms: 10_000, totalP95Ms: 30_000 } as const;

const p95 = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)] ?? NaN; };

type CarRun = { slug: string; handBody: string; gen?: { firstTokenMs: number | null; ms: number; finish: string | null; cost: number | null; chars: number }; audit?: Audit; render?: RenderResult; error?: string };

async function main() {
  requireModelEnv();
  const used: string[] = JSON.parse(readFileSync(`${ROOT}e0/data/_fetch-log.json`, "utf8")).used;
  const vpic: Record<string, { vehicleType: Snapshot["car"]["vehicleType"] }> = JSON.parse(readFileSync(`${ROOT}eval/vpic-e0.json`, "utf8"));
  const slugs = used.filter((s) => !only || s.startsWith(only));
  const id = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = `${ROOT}eval/runs/${id}`;
  mkdirSync(dir, { recursive: true });
  const cars: CarRun[] = [];
  const snaps = new Map<string, Snapshot>();

  // 1. generate (in parallel batches)
  const queue = [...slugs];
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => {
    for (let slug = queue.shift(); slug; slug = queue.shift()) {
      const d = JSON.parse(readFileSync(`${ROOT}e0/data/${slug}.json`, "utf8"));
      const snap = toSnapshot(d, { year: d.year, make: d.make, model: d.nhtsaModel, vehicleType: vpic[slug].vehicleType }, d.fetchedAt ?? "2026-12-11T00:00:00Z");
      snaps.set(slug, snap);
      const run: CarRun = { slug, handBody: d.body };
      cars.push(run);
      const payload = buildPayload(buildIndex(snap));
      writeFileSync(`${dir}/${slug}.user.txt`, renderUserMessage(payload));
      try {
        const g = await generate(payload);
        run.gen = { firstTokenMs: g.firstTokenMs, ms: g.ms, finish: g.finish, cost: Number((g.usage as { cost?: number } | null)?.cost ?? NaN) || null, chars: g.program.length };
        writeFileSync(`${dir}/${slug}.oui`, g.program);
        run.audit = auditProgram(g.program, buildIndex(snap));
        console.log(`${slug}: ${g.ms} ms, first token ${g.firstTokenMs} ms, ${g.program.length} chars`);
      } catch (e) {
        run.error = (e as Error).message.slice(0, 300);
        const partial = (e as { partial?: { text: string; finish: string | null } }).partial;
        if (partial) writeFileSync(`${dir}/${slug}.partial.oui`, partial.text);
        console.log(`${slug}: FAILED ${run.error}`);
      }
    }
  }));
  cars.sort((a, b) => a.slug.localeCompare(b.slug));

  // 2. render every program in headless Chrome
  const rc = new RenderChecker();
  await rc.start();
  try {
    for (const c of cars) {
      if (!c.gen) continue;
      c.render = await rc.check(readFileSync(`${dir}/${c.slug}.oui`, "utf8"), snaps.get(c.slug)!);
      if (!c.render.ok) console.log(`${c.slug}: render FAIL ${c.render.why.join("; ")}`);
    }
  } finally {
    await rc.stop();
  }

  // 3. metrics and gate
  const ok = cars.filter((c) => c.audit);
  const steps = ok.flatMap((c) => c.audit!.steps);
  const groups = ok.reduce((s, c) => s + c.audit!.recallGroups.length, 0);
  const covered = ok.reduce((s, c) => s + c.audit!.recallGroups.filter((g) => c.audit!.coveredGroups.includes(g)).length, 0);
  const kept = steps.reduce((s, x) => s + x.kept, 0), off = steps.reduce((s, x) => s + x.offFamily, 0);
  const gens = ok.map((c) => c.gen!);
  const m = {
    cars: cars.length,
    generated: ok.length,
    render: cars.filter((c) => c.render?.ok).length,
    invented: ok.reduce((s, c) => s + c.audit!.invented.length, 0),
    coverage: +(covered / Math.max(1, groups)).toFixed(4),
    coverageText: `${covered}/${groups}`,
    amended: +(steps.filter((s) => s.ok).length / Math.max(1, steps.length)).toFixed(4),
    amendedText: `${steps.filter((s) => s.ok).length}/${steps.length}`,
    hiddenSteps: steps.filter((s) => s.hidden).length,
    argShift: steps.filter((s) => s.shifted).length,
    body: ok.filter((c) => c.audit!.bodyShown === c.handBody).length,
    bodyOutsideSubset: ok.filter((c) => c.audit!.bodyModel !== c.audit!.bodyShown).length,
    firstTokenP95Ms: p95(gens.map((g) => g.firstTokenMs ?? Infinity)),
    totalP95Ms: p95(gens.map((g) => g.ms)),
    totalMaxMs: Math.max(...gens.map((g) => g.ms)),
    sameFamily: +(kept / Math.max(1, kept + off)).toFixed(4),
    sameFamilyText: `${kept}/${kept + off}`,
    stepsTopUpped: steps.filter((s) => s.topUps > 0).length,
    topUps: steps.reduce((s, x) => s + x.topUps, 0),
    partOverridden: steps.filter((s) => s.partOverridden).length,
    lamps: sum(ok.map((c) => c.audit!.lamps)),
    bands: sum(ok.map((c) => c.audit!.bands)),
    rules: sum(ok.map((c) => c.audit!.rules)),
    hiddenRecallTags: ok.reduce((s, c) => s + c.audit!.hiddenRecallTags, 0),
    hiddenLeverage: ok.reduce((s, c) => s + c.audit!.hiddenLeverage, 0),
    costUsd: +gens.reduce((s, g) => s + (g.cost ?? 0), 0).toFixed(5),
    finishes: countBy(gens.map((g) => String(g.finish))),
    zoneTapWorks: cars.filter((c) => c.render?.zoneTapChangedList).length,
    walkAwayTriggers: cars.filter((c) => c.render?.walkTriggeredAfterFail).length,
  };
  const n = slugs.length;
  const checks = {
    render: m.render >= Math.min(GATE.render, n),
    invented: m.invented <= GATE.invented,
    coverage: m.coverage >= GATE.coverage,
    amended: m.amended >= GATE.amended,
    argShift: m.argShift <= GATE.argShift,
    body: m.body >= Math.min(GATE.body, n - 1),
    firstToken: m.firstTokenP95Ms <= GATE.firstTokenP95Ms,
    total: m.totalP95Ms <= GATE.totalP95Ms,
    allGenerated: m.generated === n,
  };
  const pass = Object.values(checks).every(Boolean) && !only;
  const perCar = cars.map((c) => ({
    slug: c.slug, error: c.error, ...c.gen, render: c.render?.ok, renderWhy: c.render?.why,
    perCar: c.audit ? carPasses(c.audit) : null, body: c.audit ? `${c.audit.bodyModel}→${c.audit.bodyShown} (hand ${c.handBody})` : null,
    steps: c.audit?.steps.length, topUps: c.audit?.steps.reduce((s, x) => s + x.topUps, 0),
  }));
  const record = { id, at: new Date().toISOString(), pipeline: PIPELINE_VERSION, promptHash: PROMPT_HASH, model: process.env.DEEPSEEK_MODEL, concurrency, only: only ?? null, gate: GATE, metrics: m, checks, pass };
  writeFileSync(`${dir}/_run.json`, JSON.stringify({ ...record, perCar }, null, 1));
  appendFileSync(`${ROOT}eval/runs.jsonl`, JSON.stringify(record) + "\n");
  console.log(JSON.stringify({ metrics: m, checks, pass }, null, 1));
  console.log(pass ? "EVAL GATE: PASS" : "EVAL GATE: FAIL");
  process.exit(pass ? 0 : 1);
}

function sum<T extends Record<string, number>>(xs: T[]): T {
  const out = {} as Record<string, number>;
  for (const x of xs) for (const [k, v] of Object.entries(x)) out[k] = (out[k] ?? 0) + v;
  return out as T;
}
function countBy(xs: string[]) { const o: Record<string, number> = {}; for (const x of xs) o[x] = (o[x] ?? 0) + 1; return o; }

main().catch((e) => { console.error((e as Error).message); process.exit(2); });
