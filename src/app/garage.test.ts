import { describe, expect, it } from "vitest";
import { GARAGE_CAP, GARAGE_KEY, candidateLabel, entryId, loadGarage, removeFromGarage, saveToGarage, type GarageEntry } from "./garage";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m }; };
const entry = (label: string, over: Partial<GarageEntry> = {}): GarageEntry => {
  const e = { kind: "preset" as const, presetSlug: "2012-ford-focus", label, year: 2012, make: "FORD", model: "FOCUS", pipeline: "2.test", savedAt: "2026-12-11T00:00:00Z", state: { $s1: "fail" }, cuts: {}, ...over };
  return { ...e, id: entryId(e) };
};

describe("garage (R19)", () => {
  it("saves, reloads, updates in place and removes", () => {
    const s = mem();
    expect(saveToGarage(s, entry("Focus A")).ok).toBe(true);
    expect(saveToGarage(s, entry("Focus A", { state: { $s1: "pass" } })).ok).toBe(true);
    expect(loadGarage(s)).toHaveLength(1);
    expect(loadGarage(s)[0].state).toEqual({ $s1: "pass" });
    expect(removeFromGarage(s, entry("Focus A").id)).toEqual([]);
  });
  it("refuses an 11th car and keeps the 10 (the app asks to delete one first)", () => {
    const s = mem();
    for (let i = 0; i < GARAGE_CAP; i++) expect(saveToGarage(s, entry(`car ${i}`)).ok).toBe(true);
    const r = saveToGarage(s, entry("car 11"));
    expect(r).toMatchObject({ ok: false, reason: "cap" });
    expect(loadGarage(s)).toHaveLength(GARAGE_CAP);
    expect(saveToGarage(s, entry("car 3", { state: {} })).ok).toBe(true); // updating an existing car still works at the cap
  });
  it("reports a full storage quota instead of throwing", () => {
    const s = { getItem: () => null, setItem: () => { throw new DOMException("full", "QuotaExceededError"); } };
    expect(saveToGarage(s, entry("x"))).toMatchObject({ ok: false, reason: "quota" });
  });
  it("treats corrupt storage as an empty garage", () => {
    const s = mem();
    s.m.set(GARAGE_KEY, "{not json");
    expect(loadGarage(s)).toEqual([]);
    s.m.set(GARAGE_KEY, JSON.stringify([{ nope: 1 }, entry("ok")]));
    expect(loadGarage(s).map((e) => e.label)).toEqual(["ok"]);
  });
  it("keys a car by make/model/year/label and pipeline version", () => {
    expect(entry("A").id).toBe("FORD/FOCUS/2012/A@2.test");
    expect(entry("A", { pipeline: "2.other" }).id).not.toBe(entry("A").id);
  });
  it("suggests a free label for a second car of the same model", () => {
    expect(candidateLabel([], "2012 Ford Focus")).toBe("2012 Ford Focus");
    expect(candidateLabel([entry("2012 Ford Focus"), entry("2012 Ford Focus #2")], "2012 Ford Focus")).toBe("2012 Ford Focus #3");
  });
});
