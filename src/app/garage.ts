// R19: saved cars in localStorage. At most 10; the 11th asks the buyer to delete one first; a full
// storage quota shows a "garage full" card instead of failing silently.
import type { Snapshot } from "../domain/evidence";

export const GARAGE_KEY = "hoodtap.garage.v1";
export const GARAGE_CAP = 10;

export type GarageEntry = {
  id: string;
  kind: "preset" | "custom";
  presetSlug?: string;
  label: string;
  year: number;
  make: string;
  model: string;
  pipeline: string;
  savedAt: string;
  /** the Renderer's state snapshot: step marks, $screen, $asking … */
  state: Record<string, unknown>;
  /** the buyer's own dollars per leverage source */
  cuts: Record<string, number>;
  /** custom cars only (stage B): their program and compact snapshot */
  program?: string;
  snapshot?: Snapshot;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type SaveResult = { ok: true; entries: GarageEntry[] } | { ok: false; reason: "cap" | "quota"; entries: GarageEntry[] };

export const entryId = (e: Pick<GarageEntry, "make" | "model" | "year" | "label" | "pipeline">) => `${e.make}/${e.model}/${e.year}/${e.label}@${e.pipeline}`;

export function loadGarage(s: StorageLike): GarageEntry[] {
  try {
    const raw = JSON.parse(s.getItem(GARAGE_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((e) => e && typeof e.id === "string" && typeof e.label === "string") : [];
  } catch {
    return [];
  }
}

function write(s: StorageLike, entries: GarageEntry[]): "ok" | "quota" {
  try {
    s.setItem(GARAGE_KEY, JSON.stringify(entries));
    return "ok";
  } catch {
    return "quota"; // QuotaExceededError (or storage disabled): the caller shows the "garage full" card
  }
}

/** Saves or updates an entry (same id = same car and label). New entries go first. */
export function saveToGarage(s: StorageLike, entry: GarageEntry): SaveResult {
  const entries = loadGarage(s);
  const i = entries.findIndex((e) => e.id === entry.id);
  const next = i >= 0 ? entries.map((e, j) => (j === i ? entry : e)) : [entry, ...entries];
  if (i < 0 && entries.length >= GARAGE_CAP) return { ok: false, reason: "cap", entries };
  return write(s, next) === "ok" ? { ok: true, entries: next } : { ok: false, reason: "quota", entries };
}

export function removeFromGarage(s: StorageLike, id: string): GarageEntry[] {
  const next = loadGarage(s).filter((e) => e.id !== id);
  write(s, next);
  return next;
}

/** "2012 Ford Focus", then "2012 Ford Focus #2" … so two cars of one model on two lots stay apart. */
export function candidateLabel(entries: GarageEntry[], base: string): string {
  const taken = new Set(entries.map((e) => e.label));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} #${n}`)) return `${base} #${n}`;
}
