// What the host knows and the model does not: the NHTSA evidence index for the car on screen, the
// buyer's own numbers. Every component reads its numbers from here, not from the model's arguments.
import { createContext, useContext } from "react";
import { useGetFieldValue } from "@openuidev/react-lang";
import type { EvidenceIndex } from "../../domain/evidence";

export type HostState = {
  ix: EvidenceIndex | null;
  /** dollars the buyer wants off per leverage source number; typed by the buyer, never by the model */
  cuts: Record<string, number>;
  setCut: (source: string, dollars: number | null) => void;
  /** recall campaigns the seller proved were already fixed (excluded from OfferMeter total) */
  dismissedRecalls?: Record<string, boolean>;
  toggleRecallDismissed?: (campaign: string) => void;
  /** count of steps currently marked fail (for cross-phase PhaseBar badge) */
  failCount?: number;
};

export const EvidenceContext = createContext<HostState>({ ix: null, cuts: {}, setCut: () => {} });
export const useHost = () => useContext(EvidenceContext);

export const nhtsaRecallUrl = (campaign: string) => `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(campaign)}`;
export const nhtsaComplaintsUrl = (ix: EvidenceIndex | null) => {
  if (!ix) return "https://www.nhtsa.gov/recalls";
  const { year, make, model } = ix.snap.car;
  return `https://www.nhtsa.gov/vehicle/${encodeURIComponent(String(year))}/${encodeURIComponent(make)}/${encodeURIComponent(model)}#complaints`;
};

export const arr = <T = unknown,>(v: unknown): T[] => (Array.isArray(v) ? (v.filter((x) => x != null) as T[]) : []);
export const str = (v: unknown): string => (v == null ? "" : String(v));
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const reports = (n: number) => `${n} owner report${n === 1 ? "" : "s"}`;
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Current value of a program $variable (e.g. "$zone"), read live from the Renderer's store. */
export function useVar(name: string): unknown {
  return useGetFieldValue()(undefined, name);
}

/** "2015 HONDA CR-V" → "2015 Honda CR-V": words with digits, hyphens or ≤3 letters stay as NHTSA writes them. */
export function carName(year: number, make: string, model: string): string {
  const word = (w: string) => (/[\d-]/.test(w) || w.length <= 3 ? w : titleCase(w));
  return [String(year), ...make.split(" ").map(word), ...model.split(" ").map(word)].join(" ");
}

const KEEP = new Set(["ABS", "NHTSA", "VIN", "TPMS", "CVT", "SRS", "ESC", "EPS", "AC", "A/C", "ODI", "SUV", "EV", "USA", "US", "TL", "OK", "AWD", "FWD", "RPM", "MPH", "CEL", "DTC", "ECM", "PCM", "TCM", "BCM"]);
/** NHTSA narratives are often ALL CAPS; show them in sentence case (same words, easier to read). */
export function readable(text: string): string {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (!letters || letters.replace(/[^A-Z]/g, "").length / letters.length < 0.8) return text;
  const lower = text.toLowerCase().replace(/\b([a-z/]+)\b/g, (w) => (KEEP.has(w.toUpperCase()) ? w.toUpperCase() : w));
  return lower.replace(/(^\s*|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\bi\b/g, "I");
}
