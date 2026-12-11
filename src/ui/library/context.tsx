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
};

export const EvidenceContext = createContext<HostState>({ ix: null, cuts: {}, setCut: () => {} });
export const useHost = () => useContext(EvidenceContext);

export const arr = <T = unknown,>(v: unknown): T[] => (Array.isArray(v) ? (v.filter((x) => x != null) as T[]) : []);
export const str = (v: unknown): string => (v == null ? "" : String(v));
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const reports = (n: number) => `${n} owner report${n === 1 ? "" : "s"}`;
export const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

/** Current value of a program $variable (e.g. "$zone"), read live from the Renderer's store. */
export function useVar(name: string): unknown {
  return useGetFieldValue()(undefined, name);
}
