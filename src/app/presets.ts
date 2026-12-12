import type { Snapshot } from "../domain/evidence";

export type PresetMeta = { slug: string; year: number; make: string; model: string; label: string; kind: string; complaints: number; recalls: number };
/** Recorded with scripts/record-presets.ts; one per body shape the design doc promises. */
export const PRESETS: PresetMeta[] = [
  { slug: "2012-ford-focus", year: 2012, make: "FORD", model: "FOCUS", label: "2012 Ford Focus", kind: "Sedan", complaints: 3805, recalls: 8 },
  { slug: "2015-honda-cr-v", year: 2015, make: "HONDA", model: "CR-V", label: "2015 Honda CR-V", kind: "SUV", complaints: 674, recalls: 3 },
  { slug: "2014-honda-odyssey", year: 2014, make: "HONDA", model: "ODYSSEY", label: "2014 Honda Odyssey", kind: "Minivan", complaints: 311, recalls: 5 },
];

export type PresetFile = {
  version: 1;
  slug: string;
  pipeline: string;
  recordedAt: string;
  model: string | null;
  program: string;
  snapshot: Snapshot;
  take: { firstTokenMs: number | null; ms: number; finish: string | null; cost: number | null };
};
