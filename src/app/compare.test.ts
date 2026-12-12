import { describe, expect, it } from "vitest";
import { evalWalkAway, summarizeForCompare } from "./compare";
import type { GarageEntry } from "./garage";
import type { Snapshot } from "../domain/evidence";

describe("Garage Compare helpers", () => {
  const prog = `stamp = WalkAwayStamp($s1 == "fail" || $s4 == "fail", [r1])`;

  it("evalWalkAway returns true only when a referenced high-risk step is fail", () => {
    expect(evalWalkAway(prog, { $s1: "pass", $s2: "fail" })).toBe(false);
    expect(evalWalkAway(prog, { $s1: "pass", $s4: "fail" })).toBe(true);
    expect(evalWalkAway(undefined, { $s1: "fail" })).toBe(false);
  });

  it("summarizeForCompare extracts counts, walk-away status, and asking/offer math", () => {
    const snap: Snapshot = {
      version: 1,
      car: { year: 2016, make: "SUBARU", model: "OUTBACK", vehicleType: ["car"] },
      fetchedAt: "2026-12-12T00:00:00Z",
      totals: { complaints: 420, crashes: 12, fires: 2, injuries: 5, speedNarratives: 30 },
      odiFams: [],
      complaints: [],
      recalls: [{ campaign: "18V123000", component: "ENGINE", group: "ENGINE", family: "ENGINE", summary: "", consequence: "", remedy: "", parkIt: false, parkOutSide: false, reported: "" }],
    };
    const entry: GarageEntry = {
      id: "SUBARU/OUTBACK/2016/Green Outback@2.test",
      kind: "custom",
      label: "Green Outback",
      year: 2016,
      make: "SUBARU",
      model: "OUTBACK",
      pipeline: "2.test",
      savedAt: "2026-12-12T00:00:00Z",
      state: { $s1: "fail", $s2: "pass", $asking: 14500 },
      cuts: { "18V123000": 500 },
      program: prog,
      snapshot: snap,
    };
    const row = summarizeForCompare(entry);
    expect(row.complaints).toBe(420);
    expect(row.recalls).toBe(1);
    expect(row.crashes).toBe(12);
    expect(row.fires).toBe(2);
    expect(row.fails).toBe(1);
    expect(row.passes).toBe(1);
    expect(row.walkAway).toBe(true);
    expect(row.asking).toBe(14500);
    expect(row.offer).toBe(14000);
  });
});
