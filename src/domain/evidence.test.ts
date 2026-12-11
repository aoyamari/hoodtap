import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import {
  LAMPS, LAMP_FAMILIES, buildIndex, buildPayload, checkCited, checkLamp, checkStep, compactSnapshot, complaintsByComponent,
  family, lookupNumber, payloadOdis, regexSpeeds, toSnapshot, type RawComplaint, type RawRecall,
} from "./evidence";
import { PayloadSchema, renderUserMessage } from "./request";

const E0 = new URL("../../e0/", import.meta.url).pathname;
const VPIC = JSON.parse(readFileSync(new URL("../../eval/vpic-e0.json", import.meta.url), "utf8"));
const e0Cars: string[] = JSON.parse(readFileSync(E0 + "data/_fetch-log.json", "utf8")).used;
const loadE0 = (slug: string) => {
  const d = JSON.parse(readFileSync(`${E0}data/${slug}.json`, "utf8"));
  return toSnapshot(d, { year: d.year, make: d.make, model: d.nhtsaModel, vehicleType: VPIC[slug].vehicleType }, "2026-12-11T00:00:00Z");
};

// ---------- a small synthetic car ----------
const C = (odi: number, components: string, extra: Partial<RawComplaint> = {}): RawComplaint => ({ odiNumber: odi, components, summary: "x", ...extra });
const raw = {
  complaints: [
    C(11000001, "ENGINE", { crash: true }),
    C(11000002, "ENGINE", { summary: "stalled at 45 mph on the highway" }),
    C(11000003, "ENGINE"),
    C(11000004, "ENGINE"),
    C(11000005, "AIR BAGS"),
    C(11000006, "AIR BAGS"),
    C(11000007, "SERVICE BRAKES, HYDRAULIC"),
    C(11000008, "STEERING,ELECTRICAL SYSTEM"),
    C(11000009, "POWER TRAIN"),
  ],
  recalls: [
    { NHTSACampaignNumber: "14V001000", Component: "AIR BAGS:FRONTAL:DRIVER SIDE:INFLATOR MODULE", Summary: "air bag" },
    { NHTSACampaignNumber: "12E035000", Component: "EQUIPMENT:OTHER:LABELS", Summary: "equipment label" },
    { NHTSACampaignNumber: "15V100000", Component: "LATCHES/LOCKS/LINKAGES:DOORS", Summary: "door latch" },
  ] as RawRecall[],
};
const ix = buildIndex(toSnapshot(raw, { year: 2014, make: "TEST", model: "CAR", vehicleType: ["car"] }, "2026-12-11T00:00:00Z"));
const odis = (r: { shown: { odi: string }[] }) => r.shown.map((s) => s.odi);

describe("checkStep: one family per step, top-up to min(3, family total)", () => {
  it.each([
    {
      name: "off-family ODI is hidden and the step is topped up from its own family",
      step: { part: "ENGINE", odi: ["11000001", "11000005"] },
      want: { family: "ENGINE", source: "part", shown: ["11000001", "11000002", "11000004"], offFamily: ["11000005"], topUps: 2 },
    },
    {
      name: "a campaign number in the ODI slot is dropped, never counted as a complaint",
      step: { part: "AIR BAGS", odi: ["14V001000", "11000005", "11000006"] },
      want: { family: "AIR BAGS", source: "part", shown: ["11000005", "11000006"], notFound: ["14V001000"], topUps: 0 },
    },
    {
      name: "a non-campaign value in the recall slot (argument shift) is ignored",
      step: { part: "ENGINE", odi: ["11000001", "11000002", "11000003"], recall: "high" },
      want: { family: "ENGINE", source: "part", shown: ["11000001", "11000002", "11000003"], recall: null },
    },
    {
      name: "the recall family wins over a different declared part",
      step: { part: "ENGINE", odi: ["11000005", "11000001"], recall: "14V001000" },
      want: { family: "AIR BAGS", source: "recall", shown: ["11000005", "11000006"], recall: "14V001000", partOverridden: true, topUps: 1 },
    },
    {
      name: "equipment campaigns (E) are real recalls; a family with no complaints shows 0 with the recall",
      step: { part: "EQUIPMENT", odi: [], recall: "12E035000" },
      want: { family: "EQUIPMENT", source: "recall", shown: [], recall: "12E035000", status: "shown" },
    },
    {
      name: "a part that is not a family of this car falls back to the majority of cited ODIs",
      step: { part: "WINDOWS", odi: ["11000007", "11000002", "11000003"] },
      want: { family: "ENGINE", source: "majority", shown: ["11000002", "11000003", "11000001"], offFamily: ["11000007"], topUps: 1 },
    },
    {
      name: "a part given as an NHTSA component name maps to its family",
      step: { part: "service brakes, hydraulic", odi: ["11000007"] },
      want: { family: "BRAKES", source: "part", shown: ["11000007"], topUps: 0 },
    },
    {
      name: "odi null or not an array means nothing cited; the declared part still grounds the step",
      step: { part: "POWER TRAIN", odi: null },
      want: { family: "POWER TRAIN", source: "part", shown: ["11000009"], topUps: 1 },
    },
    {
      name: "no recall, no known part and no real ODI: the step is hidden",
      step: { part: "ROOF", odi: ["99999999"] },
      want: { family: null, source: null, shown: [], notFound: ["99999999"], status: "hidden" },
    },
    {
      name: "an invented campaign in the recall slot does not ground the step",
      step: { part: "NOPE", odi: [], recall: "19V999000" },
      want: { family: null, source: null, shown: [], status: "hidden" },
    },
  ])("$name", ({ step, want }) => {
    const r = checkStep(ix, step);
    expect(r.family).toBe(want.family);
    expect(r.familySource).toBe(want.source);
    expect(odis(r)).toEqual(want.shown);
    if ("offFamily" in want) expect(r.offFamily).toEqual(want.offFamily);
    if ("notFound" in want) expect(r.notFound).toEqual(want.notFound);
    if ("topUps" in want) expect(r.topUps).toBe(want.topUps);
    if ("recall" in want) expect(r.recall?.campaign ?? null).toBe(want.recall);
    if ("partOverridden" in want) expect(r.partOverridden).toBe(want.partOverridden);
    if ("status" in want) expect(r.status).toBe(want.status);
  });

  it("marks host top-ups so the screen can say which reports Hoodtap added", () => {
    const r = checkStep(ix, { part: "ENGINE", odi: ["11000003"] });
    expect(r.shown.map((s) => s.addedByHost)).toEqual([false, true, true]);
    expect(r.familyTotal).toBe(4);
  });
});

describe("numbers outside InspectionStep (no top-up)", () => {
  it("every DashLamp value has a lamp → family entry", () => {
    for (const l of LAMPS) expect(LAMP_FAMILIES[l]?.length, l).toBeGreaterThan(0);
  });
  it("DashLamp keeps only ODIs of the lamp's families", () => {
    expect(odis(checkLamp(ix, "airbag", ["11000005", "11000001"]))).toEqual(["11000005"]);
    expect(odis(checkLamp(ix, "abs", ["11000005"]))).toEqual([]);
    expect(odis(checkLamp(ix, "not_a_lamp", ["11000005"]))).toEqual([]);
  });
  it("SymptomBand / WalkAwayRule: a real campaign decides the family, then part, then majority", () => {
    const w = checkCited(ix, "ENGINE", ["14V001000", "11000005", "11000001"]);
    expect(w.family).toBe("AIR BAGS");
    expect(odis(w)).toEqual(["11000005"]);
    expect(w.recalls.map((r) => r.campaign)).toEqual(["14V001000"]);
    expect(odis(checkCited(ix, "ENGINE", ["11000001", "11000005"]))).toEqual(["11000001"]);
    expect(checkCited(ix, "ENGINE", ["19V999000", "12345678"]).notFound).toEqual(["19V999000", "12345678"]);
  });
  it("lookupNumber tells real campaigns and ODIs from invented ones", () => {
    expect(lookupNumber(ix, "15V100000")?.kind).toBe("recall");
    expect(lookupNumber(ix, "11000009")?.kind).toBe("complaint");
    expect(lookupNumber(ix, "15V100001")).toBeNull();
    expect(lookupNumber(ix, "11000010")).toBeNull();
  });
  it("complaints_by_component answers from the index, by family", () => {
    const q = complaintsByComponent(ix, "Air Bags");
    expect(q.total).toBe(2);
    expect(q.rows.map((r) => r.odi)).toEqual(["11000006", "11000005"]);
    expect(complaintsByComponent(ix, "SERVICE BRAKES, HYDRAULIC").total).toBe(1);
  });
});

describe("speed regex (golden: 50 labeled E0 narratives, single labeler)", () => {
  it("keeps F1 0.911 against labels-claude.json", () => {
    const sample: { id: string; text: string }[] = JSON.parse(readFileSync(E0 + "speed/sample.json", "utf8"));
    const { labels } = JSON.parse(readFileSync(E0 + "speed/labels-claude.json", "utf8")) as { labels: Record<string, number[]> };
    let tp = 0, fp = 0, fn = 0;
    for (const x of sample) {
      const g = new Set(labels[x.id]), p = new Set(regexSpeeds(x.text));
      for (const v of p) g.has(v) ? tp++ : fp++;
      for (const v of g) if (!p.has(v)) fn++;
    }
    const P = tp / (tp + fp), R = tp / (tp + fn);
    expect(+((2 * P * R) / (P + R)).toFixed(3)).toBe(0.911);
  });
  it("reads ranges and units", () => {
    expect(regexSpeeds("shudder between 15 and 20 mph, later at 45 miles per hour")).toEqual([15, 20, 45]);
    expect(regexSpeeds("no speed here, 2014 model")).toEqual([]);
  });
});

describe("model input built from real NHTSA data (20 E0 cars)", () => {
  it.each(e0Cars)("%s: payload fits the strict schema and 96 KB, and matches the E0 v2 probe input", async (slug) => {
    const snap = loadE0(slug);
    const p = buildPayload(buildIndex(snap));
    expect(PayloadSchema.safeParse(p).success).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(p)).length).toBeLessThan(96 * 1024);
    const { buildInput } = await import(/* @vite-ignore */ E0 + "scripts/probe-input.mjs");
    const e0Lines: string[] = buildInput(`${E0}data/${slug}.json`, { grouped: true }).user.split("\n");
    const ours = renderUserMessage(p).split("\n");
    // Two lines differ on purpose: CAR (body options from vPIC, R10) and RECALL GROUPS (campaigns per group).
    expect(ours[0]).toMatch(/^CAR: .+ \(US market\) · body options: /);
    const rg = (l: string) => l.startsWith("RECALL GROUPS");
    expect(ours.slice(1).filter((l) => !rg(l))).toEqual(e0Lines.slice(1).filter((l) => !rg(l)));
    const groups = e0Lines.find(rg)!.split(": ").slice(1).join(": ").split(" ; ");
    expect(ours.find(rg)).toBe(`${e0Lines.find(rg)!.split("): ")[0]}): ${groups.map((g) => `${g}: ${p.recalls.filter((r) => r.group === g).map((r) => r.campaign).join(", ")}`).join(" ; ")}`);
  });

  it("compact preset snapshot keeps every ODI's family, the payload ODIs, and ≤20 texts per family", () => {
    const full = loadE0("2012-ford-focus");
    const p = buildPayload(buildIndex(full));
    const small = compactSnapshot(full, payloadOdis(p));
    expect(small.odiFams.length).toBe(full.complaints.length);
    const texts = new Set(small.complaints.map((c) => c.odi));
    for (const o of payloadOdis(p)) expect(texts.has(o)).toBe(true);
    const fullIx = buildIndex(full);
    for (const [f, list] of fullIx.ranked) for (const c of list.slice(0, 20)) expect(texts.has(c.odi), f).toBe(true);
    expect(small.complaints.length).toBeLessThan(full.complaints.length);
    // the same payload comes out of the compact snapshot's index for checks that only need families
    const a = checkStep(buildIndex(full), { part: "POWER TRAIN", odi: p.groups[0].members.map((m) => m.odi) });
    const b = checkStep(buildIndex(small), { part: "POWER TRAIN", odi: p.groups[0].members.map((m) => m.odi) });
    expect(odis(b)).toEqual(odis(a));
    expect(JSON.stringify(small).length).toBeLessThan(400_000);
  });

  it("family() maps NHTSA components the same way as E0", () => {
    expect(family("SERVICE BRAKES, HYDRAULIC")).toBe("BRAKES");
    expect(family(" electronic stability control (esc) ")).toBe("STABILITY");
    expect(family("AIR BAGS")).toBe("AIR BAGS");
  });
});
