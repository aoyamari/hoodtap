# Hoodtap

**Burn the chat.** A mobile-first used-car inspection app powered by OpenUI and real NHTSA data. No chatbot — 5 full-screen phases, zero LLM calls on clicks, zero fabricated ODI numbers.

[Live demo](https://hoodtap.netlify.app) · OpenUI "Burn The Chat" Track 2 entry · Live custom US car lookup + 3 instant presets

## What it does

Walk around a used car with what owners told NHTSA. Five phases:

1. **Scan** — interactive 3D hologram scanner (`HoloCar3D`, Three.js WebGL with 2D thermal fallback). Thermal hot spots show where this model-year breaks. Tap a zone to read owner complaints.
2. **Walk around** — checklist built from real recall campaigns. Each step cites actual ODI numbers. Mark pass/fail/skip.
3. **Cabin & engine** — dashboard lamp replica. Every lamp is backed by matching owner reports.
4. **Test drive** — drag the speed needle. Symptom bands light up where owners reported trouble at that speed.
5. **Deal** — type the asking price. Leverage points are grounded in real recalls and your failed checks, with clickable NHTSA links, an *"Already fixed"* toggle for recalls, a one-tap deal summary copy, and a reactive **WALK AWAY** stamp.

Also included:
- **Inspect any US car** — enter any US Year/Make/Model on Home to fetch live NHTSA complaints & recalls and stream a bespoke OpenUI program via `/api/generate` (plus 3 instant presets with 0 model calls).
- **Inspect OpenUI** — toggleable drawer showing the generated `.oui` program and render-time verification status (`0 fabricated ODIs · 0 LLM calls on clicks`).
- **Garage Compare** — save multiple cars locally and compare NHTSA records, failed checks, `WALK AWAY` status, and asking prices side by side (100% local, 0 LLM calls).

Every number on screen comes from the NHTSA index. The model only decides *what to show and where*. The host verifies everything at render time: invented numbers are hidden, top-ups are labeled, dollar amounts are buyer-only.

## Run locally

```bash
git clone https://github.com/aoyamari/hoodtap.git && cd hoodtap
npm ci
npm run dev          # Vite dev server at localhost:5330
```

No API key needed locally — ships with 3 recorded presets that replay through the live rhythm with 0 model calls. Live custom car lookup uses `/api/generate` on Netlify Edge Functions.

## Tests

```bash
npx vitest run         # 99 unit tests (evidence, request, generate-core, stream, garage, compare, batcher, context, HoloCar3D)
npx playwright install chromium
npx playwright test    # 19 e2e flows against production build (presets, live SSE lookup, garage compare, desktop layout)
npx eslint .           # layer lint (no restricted imports)
npx tsc --noEmit       # strict typecheck
npm run build          # 453 KB JS + 12 KB CSS (gzipped)
```

## Architecture

```
src/
  domain/          Pure functions — every UI component and eval tool calls these
    evidence.ts    checkStep, checkLamp, checkCited, lookupNumber (real vs. invented)
    families.ts    NHTSA component → family normalization
    request.ts     Zod strictObject schema + user message template
    nhtsa.ts       Public NHTSA API (no key), vPIC vehicle classes
  ui/library/      OpenUI component library (InspectionStep, DashLamp, SymptomBand, etc.)
  app/             React shell: preset replay, garage (localStorage), batcher
netlify/
  edge-functions/  /api/generate — validated, rate-limited SSE proxy
  shared/          Core handler (shared by Edge, eval, and unit tests)
scripts/           Build prompt, eval gate (20 cars, headless Chrome), preset recorder
eval/              Run logs (runs.jsonl) + per-car .oui programs
```

**Key design decisions:**
- **Render-time verification**: every ODI, campaign number, and family name is checked against the snapshot index before rendering. Invented numbers never appear.
- **Host top-ups**: when the model cites fewer than 3 matching owner reports, the host adds the next best ones (same family, transparent label).
- **No money from the model**: the OfferMeter dollar math is buyer-only. The prompt forbids dollar amounts.
- **Prompt built at build time**: the system prompt is generated from the OpenUI library schema (`scripts/build-prompt.ts`) and checked into `src/generated/`.

## Eval gate (Floor A, final run)

20 model-year cars through the full pipeline (buildPayload → /api/generate core → stream → host checks → headless Chrome render). Model: `deepseek-flash`, concurrency 3, cost $0.015 total.

| Metric | Threshold | Result |
|--------|-----------|--------|
| Render (no errors) | 20/20 | **20/20** |
| Fabricated ODI numbers | 0 | **0** |
| Recall group coverage | ≥95% | **107/107 (100%)** |
| Steps above evidence rule | 100% | **253/253** |
| Argument shift | 0 | **0** |
| Body matches hand label | ≥19/20 | **20/20** |
| First-token p95 | ≤10s | **5.7s** |
| Total latency p95 | ≤30s | **23.7s** |
| WalkAway stamp triggered | — | **20/20** |

## License

MIT