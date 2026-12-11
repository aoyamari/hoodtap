// NHTSA public APIs (CORS-enabled, no key): complaints, recalls, the product picker, and vPIC vehicle
// classes. Used by the browser for live cars and the recall check, and by the preset recorder in Node.
import { toSnapshot, type CarId, type RawComplaint, type RawRecall, type Snapshot } from "./evidence";
import { VEHICLE_TYPES, type VehicleType } from "./request";

export const NHTSA_API = "https://api.nhtsa.gov";
export const VPIC_API = "https://vpic.nhtsa.dot.gov/api/vehicles";
export const FETCH_TIMEOUT_MS = 25_000;

export class NhtsaError extends Error {
  constructor(public kind: "timeout" | "http" | "network", message: string, public status?: number) {
    super(message);
    this.name = "NhtsaError";
  }
}

export type FetchOpts = { fetch?: typeof fetch; timeoutMs?: number; signal?: AbortSignal };

async function getJson(url: string, opts: FetchOpts = {}): Promise<any> {
  const f = opts.fetch ?? globalThis.fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new NhtsaError("timeout", `NHTSA did not answer in ${Math.round((opts.timeoutMs ?? FETCH_TIMEOUT_MS) / 1000)} s`)), opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  const onOuter = () => ctl.abort(opts.signal?.reason);
  opts.signal?.addEventListener("abort", onOuter, { once: true });
  try {
    const r = await f(url, { headers: { accept: "application/json" }, signal: ctl.signal });
    // NHTSA answers 400 with an empty result list for a model name it does not know.
    if (r.status === 400) {
      const b = await r.json().catch(() => null);
      if (b && Array.isArray(b.results)) return b;
    }
    if (!r.ok) throw new NhtsaError("http", `NHTSA answered HTTP ${r.status}`, r.status);
    return await r.json();
  } catch (e) {
    if (e instanceof NhtsaError) throw e;
    if (ctl.signal.aborted && ctl.signal.reason instanceof NhtsaError) throw ctl.signal.reason;
    if (opts.signal?.aborted) throw e;
    throw new NhtsaError("network", "Could not reach NHTSA");
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onOuter);
  }
}

const q = (c: CarId) => `make=${encodeURIComponent(c.make)}&model=${encodeURIComponent(c.model)}&modelYear=${c.year}`;

export async function fetchComplaints(car: CarId, opts?: FetchOpts): Promise<RawComplaint[]> {
  return (await getJson(`${NHTSA_API}/complaints/complaintsByVehicle?${q(car)}`, opts)).results ?? [];
}
export async function fetchRecalls(car: CarId, opts?: FetchOpts): Promise<RawRecall[]> {
  return (await getJson(`${NHTSA_API}/recalls/recallsByVehicle?${q(car)}`, opts)).results ?? [];
}

// Picker: names always come from NHTSA, so the complaints API knows them (e.g. "F-150" vs "F150").
export async function fetchMakes(year: number, opts?: FetchOpts): Promise<string[]> {
  const r = await getJson(`${NHTSA_API}/products/vehicle/makes?modelYear=${year}&issueType=c`, opts);
  return [...new Set<string>((r.results ?? []).map((x: { make: string }) => x.make))].sort();
}
export async function fetchModels(year: number, make: string, opts?: FetchOpts): Promise<string[]> {
  const r = await getJson(`${NHTSA_API}/products/vehicle/models?modelYear=${year}&make=${encodeURIComponent(make)}&issueType=c`, opts);
  return [...new Set<string>((r.results ?? []).map((x: { model: string }) => x.model))].sort();
}

const norm = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** vPIC classes whose model list has this model (exact name first, then prefix); all classes when unknown. */
export async function fetchVehicleType(car: CarId, opts?: FetchOpts): Promise<VehicleType[]> {
  const m = norm(car.model);
  const lists = await Promise.all(VEHICLE_TYPES.map(async (vt) => {
    try {
      const r = await getJson(`${VPIC_API}/GetModelsForMakeYear/make/${encodeURIComponent(car.make)}/modelyear/${car.year}/vehicletype/${vt}?format=json`, opts);
      return (r.Results ?? []).map((x: { Model_Name: string }) => norm(x.Model_Name)) as string[];
    } catch {
      return [] as string[];
    }
  }));
  const exact = VEHICLE_TYPES.filter((_, i) => lists[i].includes(m));
  if (exact.length) return exact;
  const loose = VEHICLE_TYPES.filter((_, i) => lists[i].some((n) => n.startsWith(m) || m.startsWith(n)));
  return loose.length ? loose : [...VEHICLE_TYPES];
}

/** Everything about one car, fetched in parallel. NHTSA failures throw NhtsaError; vPIC never blocks. */
export async function fetchCarSnapshot(car: CarId, opts?: FetchOpts & { now?: () => Date }): Promise<Snapshot> {
  const [complaints, recalls, vehicleType] = await Promise.all([fetchComplaints(car, opts), fetchRecalls(car, opts), fetchVehicleType(car, opts)]);
  return toSnapshot({ complaints, recalls }, { ...car, vehicleType }, (opts?.now?.() ?? new Date()).toISOString());
}

/** Campaigns NHTSA lists now that a recorded snapshot does not have (the "new recall since recording" badge). */
export async function newRecallsSince(snap: Snapshot, opts?: FetchOpts): Promise<string[]> {
  const known = new Set(snap.recalls.map((r) => r.campaign));
  const now = await fetchRecalls(snap.car, opts);
  return [...new Set(now.map((r) => String(r.NHTSACampaignNumber)).filter((c) => c && !known.has(c)))];
}
