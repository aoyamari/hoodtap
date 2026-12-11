import { describe, expect, it, vi } from "vitest";
import { NhtsaError, fetchCarSnapshot, fetchComplaints, fetchModels, fetchVehicleType, newRecallsSince } from "./nhtsa";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const car = { year: 2015, make: "FORD", model: "F-150" };

describe("NHTSA fetch", () => {
  it("treats NHTSA's 400-with-empty-results (unknown model name) as no complaints", async () => {
    const fetch = vi.fn(async () => json(400, { count: 0, message: "Results returned successfully", results: [] }));
    expect(await fetchComplaints(car, { fetch })).toEqual([]);
  });

  it("raises an http error for 5xx", async () => {
    const fetch = vi.fn(async () => json(503, { message: "down" }));
    await expect(fetchComplaints(car, { fetch })).rejects.toMatchObject({ kind: "http", status: 503 });
  });

  it("times out after the configured limit (25 s in the app) with a timeout error", async () => {
    const fetch = vi.fn((_u: string | URL | Request, init?: RequestInit) => new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    }));
    const err = await fetchComplaints(car, { fetch: fetch as typeof globalThis.fetch, timeoutMs: 30 }).catch((e) => e);
    expect(err).toBeInstanceOf(NhtsaError);
    expect(err.kind).toBe("timeout");
  });

  it("turns a network failure into a network error", async () => {
    const fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    await expect(fetchComplaints(car, { fetch })).rejects.toMatchObject({ kind: "network" });
  });

  it("lists picker models from the products API, de-duplicated and sorted", async () => {
    const fetch = vi.fn(async () => json(200, { results: [{ model: "F-150" }, { model: "EXPLORER" }, { model: "F-150" }] }));
    expect(await fetchModels(2015, "FORD", { fetch })).toEqual(["EXPLORER", "F-150"]);
  });
});

describe("vPIC vehicle class", () => {
  const vpic = (byType: Record<string, string[]>) => vi.fn(async (u: string | URL | Request) => {
    const t = String(u).match(/vehicletype\/(\w+)/)![1];
    return json(200, { Results: (byType[t] ?? []).map((Model_Name) => ({ Model_Name })) });
  });
  it("uses exact name matches across classes", async () => {
    expect(await fetchVehicleType({ year: 2014, make: "RAM", model: "1500" }, { fetch: vpic({ mpv: ["1500"], truck: ["1500", "2500"] }) })).toEqual(["mpv", "truck"]);
  });
  it("falls back to a prefix match (Silverado 1500 vs Silverado)", async () => {
    expect(await fetchVehicleType({ year: 2015, make: "CHEVROLET", model: "SILVERADO 1500" }, { fetch: vpic({ truck: ["Silverado"] }) })).toEqual(["truck"]);
  });
  it("returns every class when vPIC knows nothing, and never throws", async () => {
    const fetch = vi.fn(async () => { throw new TypeError("offline"); });
    expect(await fetchVehicleType({ year: 2015, make: "X", model: "Y" }, { fetch })).toEqual(["car", "mpv", "truck"]);
  });
});

describe("snapshot and recall check", () => {
  const fetchAll = vi.fn(async (u: string | URL | Request) => {
    const s = String(u);
    if (s.includes("complaintsByVehicle")) return json(200, { results: [{ odiNumber: 11000001, components: "ENGINE", summary: "stalls at 40 mph" }] });
    if (s.includes("recallsByVehicle")) return json(200, { results: [{ NHTSACampaignNumber: "15V100000", Component: "ENGINE:COOLING" }, { NHTSACampaignNumber: "16V200000", Component: "AIR BAGS" }] });
    return json(200, { Results: [{ Model_Name: "F-150" }] });
  });
  it("builds a dated snapshot from complaints, recalls and vPIC in parallel", async () => {
    const s = await fetchCarSnapshot(car, { fetch: fetchAll, now: () => new Date("2026-12-11T10:00:00Z") });
    expect(s.fetchedAt).toBe("2026-12-11T10:00:00.000Z");
    expect(s.totals).toMatchObject({ complaints: 1, speedNarratives: 1 });
    expect(s.recalls.map((r) => r.campaign)).toEqual(["15V100000", "16V200000"]);
    expect(s.car.vehicleType).toEqual(["car", "mpv", "truck"]);
  });
  it("reports campaigns that appeared after the snapshot was recorded", async () => {
    const s = await fetchCarSnapshot(car, { fetch: fetchAll });
    s.recalls = s.recalls.slice(0, 1);
    expect(await newRecallsSince(s, { fetch: fetchAll })).toEqual(["16V200000"]);
  });
});
