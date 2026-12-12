// Floor A flows against the production build. NHTSA is always mocked; any request to the model
// endpoint or to an unexpected host fails the test.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { GARAGE_KEY, entryId, type GarageEntry } from "../src/app/garage";
import { PIPELINE_VERSION } from "../src/app/pipeline";
import type { PresetFile } from "../src/app/presets";

const preset = (slug: string): PresetFile => JSON.parse(readFileSync(new URL(`../public/presets/${slug}.json`, import.meta.url), "utf8"));
const CRV = preset("2015-honda-cr-v");
const ORIGIN = "http://127.0.0.1:5331";

type Net = { model: string[]; foreign: string[]; nhtsa: string[] };
async function guard(page: Page, recalls: (slug: string) => unknown[] | "fail" = () => CRV.snapshot.recalls.map((r) => ({ NHTSACampaignNumber: r.campaign }))): Promise<Net> {
  const net: Net = { model: [], foreign: [], nhtsa: [] };
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("/api/generate")) net.model.push(u);
    else if (u.startsWith("https://api.nhtsa.gov/")) net.nhtsa.push(u);
    else if (!u.startsWith(ORIGIN)) net.foreign.push(u);
  });
  await page.route("https://api.nhtsa.gov/**", (route) => {
    const r = recalls(route.request().url());
    return r === "fail" ? route.abort() : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: r }) });
  });
  await page.route("**/api/generate", (route) => route.abort());
  return net;
}

async function openPreset(page: Page, slug = "2015-honda-cr-v") {
  await page.goto("/");
  await page.click(`[data-preset="${slug}"]`);
  await expect(page.getByTestId("app")).toBeVisible();
  await expect(page.getByTestId("save")).toBeEnabled({ timeout: 60_000 }); // replay finished (3D WebGL init + stream replay)
}

const famOf = (p: PresetFile) => new Map(p.snapshot.odiFams);

test("home lists the three presets and no model calls", async ({ page }) => {
  const net = await guard(page);
  await page.goto("/");
  await expect(page.locator("[data-preset]")).toHaveCount(3);
  await expect(page.getByTestId("model-calls")).toHaveText("Model calls this session: 0");
  await expect(page.getByTestId("garage-empty")).toBeVisible();
  expect(net.model).toEqual([]);
});

for (const slug of ["2012-ford-focus", "2015-honda-cr-v", "2014-honda-odyssey"]) {
  test(`${slug}: opens from the recording with 0 model calls, host numbers, and only real same-family evidence`, async ({ page }) => {
    const p = preset(slug);
    const net = await guard(page, () => p.snapshot.recalls.map((r) => ({ NHTSACampaignNumber: r.campaign })));
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openPreset(page, slug);
    await expect(page.getByTestId("dataline")).toContainText("NHTSA data as of");
    // ScanSummary shows the snapshot's totals, whatever the model wrote
    const cell = (k: string) => page.locator(`[data-cell="${k}"] b`);
    await expect(cell("complaints")).toHaveText(p.snapshot.totals.complaints.toLocaleString("en-US"));
    await expect(cell("recalls")).toHaveText(String(p.snapshot.recalls.length));
    await expect(cell("crashes")).toHaveText(String(p.snapshot.totals.crashes));
    // every recall tag is a real campaign of this car
    for (const c of await page.locator("[data-testid=recalltag]").evaluateAll((els) => els.map((e) => e.getAttribute("data-campaign")))) {
      expect(p.snapshot.recalls.map((r) => r.campaign)).toContain(c);
    }
    // walk-around and cabin: open every evidence list; every ODI is real and of the step's family
    const fams = famOf(p);
    let steps = 0;
    for (const phase of ["outside", "inside"]) {
      await page.click(`[data-phase="${phase}"]`);
      const heads = page.locator("[data-testid=step] .ht-evidence-head:not([disabled])");
      for (let i = 0; i < (await heads.count()); i++) await heads.nth(i).click();
      const rows = await page.locator("[data-testid=step]").evaluateAll((els) => els.map((e) => ({
        family: e.getAttribute("data-family"), shown: Number(e.getAttribute("data-shown")), odis: [...e.querySelectorAll("[data-odi]")].map((x) => x.getAttribute("data-odi")!),
      })));
      for (const r of rows) {
        steps++;
        expect(r.odis.length).toBe(r.shown);
        for (const o of r.odis) expect(fams.get(o), `ODI ${o}`).toContain(r.family);
      }
    }
    expect(steps).toBeGreaterThanOrEqual(8);
    for (const ph of ["drive", "deal", "scan"]) {
      await page.click(`[data-phase="${ph}"]`);
      await expect(page.getByTestId("phase")).toHaveCount(1);
    }
    expect(net.model).toEqual([]);
    expect(net.foreign).toEqual([]);
    expect(net.nhtsa.every((u) => u.includes("/recalls/recallsByVehicle"))).toBe(true);
    expect(net.nhtsa.length).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test("tapping a hot zone re-queries owner reports locally, from that family only", async ({ page }) => {
  const net = await guard(page);
  await openPreset(page);
  const zones = page.locator("button[data-zone][data-family]:not([data-family=''])");
  expect(await zones.count()).toBeGreaterThan(1);
  const second = zones.nth(1);
  const fam = (await second.getAttribute("data-family"))!;
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  const list = page.getByTestId("complaintlist");
  const total = CRV.snapshot.odiFams.filter(([, f]) => f.includes(fam)).length;
  await expect(list.locator("h3")).toContainText(`${total} owner report`);
  const fams = famOf(CRV);
  for (const o of await list.locator("[data-odi]").evaluateAll((els) => els.map((e) => e.getAttribute("data-odi")!))) expect(fams.get(o)).toContain(fam);
  expect(net.model).toEqual([]);
});

test("an open evidence list does not carry over to the step in the same place on the next phase", async ({ page }) => {
  await guard(page);
  await openPreset(page);
  await page.click('[data-phase="outside"]');
  await page.locator("[data-testid=step] .ht-evidence-head").first().click();
  await expect(page.locator("[data-testid=step] .ht-evidence-head").first()).toHaveAttribute("aria-expanded", "true");
  await page.click('[data-phase="inside"]');
  await expect(page.locator("[data-testid=step] .ht-evidence-head[aria-expanded=true]")).toHaveCount(0);
});

test("failing checks: the step turns red, failed-check leverage applies, WALK AWAY triggers", async ({ page }) => {
  await guard(page);
  await openPreset(page);
  for (const phase of ["outside", "inside"]) {
    await page.click(`[data-phase="${phase}"]`);
    const fails = page.locator(".sev-high [data-v=fail]");
    for (let i = 0; i < (await fails.count()); i++) await fails.nth(i).click();
  }
  await page.click('[data-phase="outside"]');
  await expect(page.locator(".ht-step.v-fail").first()).toBeVisible();
  await page.click('[data-phase="deal"]');
  await expect(page.getByTestId("walkaway")).toHaveAttribute("data-triggered", "true");
  await expect(page.getByText("WALK AWAY", { exact: true })).toBeVisible();
});

test("OfferMeter adds up only the buyer's own numbers", async ({ page }) => {
  await guard(page);
  await openPreset(page);
  await page.click('[data-phase="deal"]');
  await expect(page.getByTestId("offer-total")).toContainText("never suggests dollar amounts");
  await page.getByTestId("asking").fill("12500");
  const cuts = page.locator("input[data-cut]");
  expect(await cuts.count()).toBeGreaterThan(0);
  await cuts.first().fill("400");
  await expect(page.getByTestId("offer-total")).toHaveAttribute("data-offer", "12100");
  await expect(page.getByTestId("offer-total")).toContainText("Open at $12,100");
  // no dollar figure on the deal screen that the buyer did not type
  const text = await page.getByTestId("phase").innerText();
  for (const m of text.match(/\$[\d,]+/g) ?? []) expect(["$12,500", "$400", "$12,100"]).toContain(m);
});

test("garage: save, reload, reopen with marks and numbers restored; Saved cars button goes to the garage", async ({ page }) => {
  await guard(page);
  await openPreset(page);
  await page.click('[data-phase="outside"]');
  const first = page.locator("[data-testid=step]").first();
  await first.locator("[data-v=fail]").click();
  const stepName = (await first.getAttribute("data-step-name"))!;
  await page.click('[data-phase="deal"]');
  await page.getByTestId("asking").fill("9800");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save-label")).toHaveValue("2015 Honda CR-V");
  await page.getByTestId("save-label").fill("Blue CR-V on Main St");
  await page.getByTestId("save-confirm").click();
  await expect(page.getByTestId("saved")).toBeVisible();
  await page.locator("[data-go='Saved cars']").click();
  await expect(page.getByTestId("garage")).toContainText("Blue CR-V on Main St");
  await page.reload();
  await expect(page.locator('[data-entry="Blue CR-V on Main St"]')).toContainText("1 checks marked");
  await page.click('[data-open="Blue CR-V on Main St"]');
  await expect(page.getByTestId("save")).toBeEnabled({ timeout: 60_000 });
  await page.click('[data-phase="outside"]');
  await expect(page.locator(`[data-step="${stepName}"][data-v=fail]`)).toHaveAttribute("aria-pressed", "true");
  await page.click('[data-phase="deal"]');
  await expect(page.getByTestId("asking")).toHaveValue("9800");
  // a second CR-V gets a free label
  await page.getByTestId("back").click();
  await page.click('[data-preset="2015-honda-cr-v"]');
  await expect(page.getByTestId("save")).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save-label")).toHaveValue("2015 Honda CR-V");
});

const seed = (n: number, pipeline = PIPELINE_VERSION, state: Record<string, unknown> = {}): GarageEntry[] => Array.from({ length: n }, (_, i) => {
  const e = { kind: "preset" as const, presetSlug: "2015-honda-cr-v", label: `Car ${i + 1}`, year: 2015, make: "HONDA", model: "CR-V", pipeline, savedAt: "2026-12-11T00:00:00Z", state, cuts: {} };
  return { ...e, id: entryId(e) };
});

test("garage cap: the 11th car asks to delete one first", async ({ page }) => {
  await guard(page);
  await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("seeded", "1"); } }, [GARAGE_KEY, JSON.stringify(seed(10))]);
  await openPreset(page);
  await page.getByTestId("save").click();
  await page.getByTestId("save-confirm").click();
  const card = page.getByTestId("garage-cap");
  await expect(card).toContainText("holds 10 cars");
  await card.locator('[data-delete="Car 3"]').click();
  await page.getByTestId("save").click();
  await page.getByTestId("save-confirm").click();
  await expect(page.getByTestId("saved")).toBeVisible();
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), GARAGE_KEY);
  expect(stored).toHaveLength(10);
  expect(stored.map((e: GarageEntry) => e.label)).not.toContain("Car 3");
});

test("garage full: a storage quota error shows the garage-full card", async ({ page }) => {
  await guard(page);
  await page.addInitScript((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === k) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return set.call(this, key, value);
    };
  }, GARAGE_KEY);
  await openPreset(page);
  await page.getByTestId("save").click();
  await page.getByTestId("save-confirm").click();
  await expect(page.getByTestId("garage-full")).toContainText("Garage full");
});

test("a car saved with an older pipeline opens with its marks cleared and a note", async ({ page }) => {
  await guard(page);
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [GARAGE_KEY, JSON.stringify(seed(1, "1.old", { $s1: "fail", $asking: 5000 }))]);
  await page.goto("/");
  await page.click('[data-open="Car 1"]');
  await expect(page.getByTestId("stale-note")).toBeVisible();
  await expect(page.getByTestId("save")).toBeEnabled({ timeout: 60_000 });
  await page.click('[data-phase="outside"]');
  await expect(page.locator("[data-v=fail][aria-pressed=true]")).toHaveCount(0);
});

test("background recall check: a new campaign shows a badge", async ({ page }) => {
  await guard(page, () => [...CRV.snapshot.recalls.map((r) => ({ NHTSACampaignNumber: r.campaign })), { NHTSACampaignNumber: "26V999000" }]);
  await openPreset(page);
  await expect(page.getByTestId("recall-badge")).toContainText("1 new recall since then: 26V999000");
});

test("background recall check: a failure is ignored", async ({ page }) => {
  await guard(page, () => "fail");
  await openPreset(page);
  await expect(page.getByTestId("recall-badge")).toHaveCount(0);
  await expect(page.getByTestId("error-card")).toHaveCount(0);
});

test("a preset that fails to load shows an error card with Try again", async ({ page }) => {
  await guard(page);
  let fail = true;
  await page.route("**/presets/2015-honda-cr-v.json", (r) => (fail ? r.fulfill({ status: 500, body: "" }) : r.continue()));
  await page.goto("/");
  await page.click('[data-preset="2015-honda-cr-v"]');
  await expect(page.getByTestId("error-card")).toContainText("Could not load this car");
  fail = false;
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("app")).toBeVisible();
});

test("bundled presets were recorded on the current pipeline", () => {
  for (const slug of ["2012-ford-focus", "2015-honda-cr-v", "2014-honda-odyssey"]) expect(preset(slug).pipeline).toBe(PIPELINE_VERSION);
});

test("custom lookup: validates inputs, streams live /api/generate SSE, increments model calls to 1, and handles 503/429 gracefully", async ({ page }) => {
  let generateMode: "ok" | "503" | "429" = "ok";
  let generateCalls = 0;

  await page.route("https://api.nhtsa.gov/complaints/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: CRV.snapshot.complaints.slice(0, 12).map((c) => ({
          odiNumber: c.odi,
          components: c.comps,
          summary: c.text,
          crash: c.crash,
          fire: c.fire,
          numberOfInjuries: c.inj,
          dateOfIncident: c.date,
        })),
      }),
    }),
  );
  await page.route("https://api.nhtsa.gov/recalls/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        results: CRV.snapshot.recalls.map((r) => ({
          NHTSACampaignNumber: r.campaign,
          Component: r.component,
          Summary: r.summary,
          Consequence: r.consequence,
          Remedy: r.remedy,
          parkIt: r.parkIt,
          parkOutSide: r.parkOutSide,
          ReportReceivedDate: r.reported,
        })),
      }),
    }),
  );
  await page.route("https://vpic.nhtsa.dot.gov/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Results: [{ Model_Name: "CR-V" }] }) }),
  );
  await page.route("**/api/generate", (route) => {
    generateCalls++;
    if (generateMode === "503") {
      return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "live_unavailable" }) });
    }
    if (generateMode === "429") {
      return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "daily_cap" }) });
    }
    const sse = [
      `data: ${JSON.stringify({ model: "mock-live", choices: [{ delta: { content: CRV.program }, finish_reason: null }] })}`,
      `data: ${JSON.stringify({ model: "mock-live", choices: [{ delta: {}, finish_reason: "stop" }] })}`,
      "data: [DONE]",
      "",
    ].join("\n\n");
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse });
  });

  await page.goto("/");
  // 1. Client-side validation blocks empty submit with 0 API calls
  await page.getByTestId("lookup-submit").click();
  await expect(page.getByTestId("lookup-error")).toBeVisible();
  expect(generateCalls).toBe(0);

  // 2. Live 503 error shows friendly card and returns safely to presets
  generateMode = "503";
  await page.getByTestId("lookup-year").fill("2015");
  await page.getByTestId("lookup-make").fill("Honda");
  await page.getByTestId("lookup-model").fill("CR-V");
  await page.getByTestId("lookup-submit").click();
  await expect(page.getByTestId("error-card")).toContainText("temporarily unavailable");
  await page.getByTestId("error-home").click();
  await expect(page.getByTestId("home")).toBeVisible();

  // 3. Live 429 error shows friendly card
  generateMode = "429";
  await page.getByTestId("lookup-year").fill("2015");
  await page.getByTestId("lookup-make").fill("Honda");
  await page.getByTestId("lookup-model").fill("CR-V");
  await page.getByTestId("lookup-submit").click();
  await expect(page.getByTestId("error-card")).toContainText("cap reached");
  await page.getByTestId("error-home").click();

  // 4. Live 200 SSE renders the OpenUI app and increments model-calls (clicks make 0 extra calls)
  generateMode = "ok";
  await page.getByTestId("lookup-year").fill("2015");
  await page.getByTestId("lookup-make").fill("Honda");
  await page.getByTestId("lookup-model").fill("CR-V");
  await page.getByTestId("lookup-submit").click();
  await expect(page.getByTestId("app")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("save")).toBeEnabled({ timeout: 30_000 });
  const callsAfterGen = generateCalls;
  await page.click('[data-phase="deal"]');
  await expect(page.getByTestId("offermeter")).toBeVisible();
  expect(generateCalls).toBe(callsAfterGen); // 0 LLM calls on clicks
  await expect(page.getByTestId("model-calls")).toHaveText(`Model calls this session: ${callsAfterGen}`);
});

test("garage compare: compares 2+ saved cars side-by-side locally with 0 LLM calls", async ({ page }) => {
  const net = await guard(page);
  const focus = preset("2012-ford-focus");
  const entries: GarageEntry[] = [
    {
      id: "FORD/FOCUS/2012/Red Focus@current",
      kind: "preset",
      presetSlug: "2012-ford-focus",
      label: "Red Focus",
      year: 2012,
      make: "FORD",
      model: "FOCUS",
      pipeline: PIPELINE_VERSION,
      savedAt: "2026-12-12T00:00:00Z",
      state: { $s1: "fail", $s2: "pass", $asking: 6500 },
      cuts: { "18V735000": 500 },
    },
    {
      id: "HONDA/CR-V/2015/Silver CR-V@current",
      kind: "preset",
      presetSlug: "2015-honda-cr-v",
      label: "Silver CR-V",
      year: 2015,
      make: "HONDA",
      model: "CR-V",
      pipeline: PIPELINE_VERSION,
      savedAt: "2026-12-12T00:00:00Z",
      state: { $s1: "pass", $asking: 13200 },
      cuts: {},
    },
  ];
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [GARAGE_KEY, JSON.stringify(entries)]);
  await page.goto("/");
  await expect(page.getByTestId("compare-btn")).toBeVisible();
  await page.getByTestId("compare-btn").click();
  await expect(page.getByTestId("compare-view")).toBeVisible();
  await expect(page.getByTestId("compare-card")).toHaveCount(2);

  const focusCard = page.locator('[data-compare-label="Red Focus"]');
  await expect(focusCard).toContainText(focus.snapshot.totals.complaints.toLocaleString("en-US"));
  await expect(focusCard).toContainText("$6,500");
  await expect(focusCard.getByTestId("compare-walkaway")).toHaveText("WALK AWAY");

  const crvCard = page.locator('[data-compare-label="Silver CR-V"]');
  await expect(crvCard).toContainText(CRV.snapshot.totals.complaints.toLocaleString("en-US"));
  await expect(crvCard).toContainText("$13,200");
  await expect(crvCard.getByTestId("compare-walkaway")).toHaveText("No deal-breaker");

  const overflow = await page.evaluate(() => document.body.scrollWidth - document.body.clientWidth);
  expect(overflow).toBe(0);
  expect(net.model).toEqual([]);
});

test("desktop deal: OfferMeter and WalkAwayStamp align at top (grid-row: 3) with 0 horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await guard(page);
  await openPreset(page, "2015-honda-cr-v");
  await page.click('[data-phase="deal"]');
  await expect(page.getByTestId("offermeter")).toBeVisible();
  await expect(page.getByTestId("walkaway")).toBeVisible();
  const rect = await page.evaluate(() => ({
    overflow: document.body.scrollWidth - document.body.clientWidth,
    offer: document.querySelector(".ht-offer")!.getBoundingClientRect(),
    walk: document.querySelector(".ht-walk")!.getBoundingClientRect(),
  }));
  expect(rect.overflow).toBe(0);
  // Side-by-side: WalkAwayStamp sits to the right of OfferMeter
  expect(rect.walk.left).toBeGreaterThan(rect.offer.right);
  // Top-aligned (no ~330px empty gap above OfferMeter)
  expect(Math.abs(rect.offer.top - rect.walk.top)).toBeLessThan(20);
});
