// Evidence rules for Hoodtap. Pure functions, no framework: the UI library, the app, the eval gate
// and the preset recorder all call these, so a number is shown on screen only if it passes here.
//
//   NHTSA raw ──toSnapshot──► Snapshot ──buildIndex──► EvidenceIndex ──buildPayload──► request (model input)
//                                                           │
//   model program props ──────────────────────────────► checkStep / checkCited ──► numbers shown + counts
//
// checkStep picks ONE component family per step, in this order:
//   1. the family of a real recall campaign in `recall`
//   2. the declared `part`, when it is a family this car actually has
//   3. the majority family of the real ODI numbers cited
// Only ODIs of that family are shown. When fewer than min(3, family total) remain, the host tops the
// step up with the next same-family complaints, ranked like the evidence groups. Counts are shown as-is.
import type { EvidencePayload, VehicleType } from "./request";

import { complaintFamilies, family, recallGroup, UNKNOWN_FAMILY } from "./families";
export { complaintFamilies, family, recallGroup, UNKNOWN_FAMILY };

// ---------- speed mentions (ported unchanged from e0/scripts/speed-regex.mjs) ----------
const NUM = "(\\d{1,3})";
const UNIT = "(?:mph|m\\.p\\.h\\.?|miles\\s+(?:per|an|a)\\s+hour|miles/hour|mi/hr|mi/h)";
const RANGE = new RegExp(`(?:between\\s+)?${NUM}\\s*(?:-|–|to|and)\\s*${NUM}\\s*${UNIT}`, "gi");
const SINGLE = new RegExp(`${NUM}\\s*\\+?\\s*${UNIT}`, "gi");
const okSpeed = (n: number) => Number.isInteger(n) && n >= 1 && n <= 150;
export function regexSpeeds(text: unknown): number[] {
  const out = new Set<number>();
  let rest = String(text ?? "");
  rest = rest.replace(RANGE, (_m, a: string, b: string) => {
    [a, b].map(Number).filter(okSpeed).forEach((n) => out.add(n));
    return " ";
  });
  for (const m of rest.matchAll(SINGLE)) {
    const n = Number(m[1]);
    if (okSpeed(n)) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

// ---------- number formats ----------
export const CAMPAIGN_RE = /^\d{2}[VETC][0-9A-Z]{6}$/;
export const ODI_RE = /^\d{7,9}$/;
export const cut = (s: unknown, n: number): string => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

// ---------- raw NHTSA shapes (only the fields Hoodtap reads) ----------
export type RawComplaint = {
  odiNumber: number | string;
  components?: string | null;
  summary?: string | null;
  crash?: boolean | null;
  fire?: boolean | null;
  numberOfInjuries?: number | null;
  dateOfIncident?: string | null;
};
export type RawRecall = {
  NHTSACampaignNumber: string;
  Component?: string | null;
  Summary?: string | null;
  Consequence?: string | null;
  Remedy?: string | null;
  parkIt?: boolean | null;
  parkOutSide?: boolean | null;
  ReportReceivedDate?: string | null;
};

// ---------- snapshot: everything the app needs about one car, without the network ----------
export type Complaint = {
  odi: string;
  comps: string;
  fams: string[];
  crash: boolean;
  fire: boolean;
  inj: number;
  mph: number[];
  date: string;
  /** Whitespace-collapsed excerpt, at most 300 characters. */
  text: string;
  /** The full narrative is longer than 150 characters (ranking input, kept from before the cut). */
  long: boolean;
};
export type Recall = {
  campaign: string;
  component: string;
  group: string;
  family: string;
  summary: string;
  consequence: string;
  remedy: string;
  parkIt: boolean;
  parkOutSide: boolean;
  reported: string;
};
export type CarId = { year: number; make: string; model: string };
export type Snapshot = {
  version: 1;
  car: CarId & { vehicleType: VehicleType[] };
  /** ISO time the NHTSA data was fetched. */
  fetchedAt: string;
  totals: { complaints: number; crashes: number; fires: number; injuries: number; speedNarratives: number };
  /** Every complaint of this car as [ODI, families], in NHTSA order: existence and family checks never need the text. */
  odiFams: [string, string[]][];
  /** Complaints with text. All of them for live data; a ranked subset in a bundled preset. */
  complaints: Complaint[];
  recalls: Recall[];
};

export function toComplaint(c: RawComplaint): Complaint {
  const text = String(c.summary ?? "");
  return {
    odi: String(c.odiNumber),
    comps: String(c.components ?? ""),
    fams: complaintFamilies(c.components),
    crash: !!c.crash,
    fire: !!c.fire,
    inj: Number(c.numberOfInjuries ?? 0) || 0,
    mph: regexSpeeds(text),
    date: String(c.dateOfIncident ?? ""),
    text: cut(text, 300),
    long: text.length > 150,
  };
}

export function toRecall(r: RawRecall): Recall {
  const group = recallGroup(r.Component);
  return {
    campaign: String(r.NHTSACampaignNumber ?? ""),
    component: String(r.Component ?? ""),
    group,
    family: family(group),
    summary: String(r.Summary ?? ""),
    consequence: String(r.Consequence ?? ""),
    remedy: String(r.Remedy ?? ""),
    parkIt: !!r.parkIt,
    parkOutSide: !!r.parkOutSide,
    reported: String(r.ReportReceivedDate ?? ""),
  };
}

export function toSnapshot(
  raw: { complaints: RawComplaint[]; recalls: RawRecall[] },
  car: CarId & { vehicleType: VehicleType[] },
  fetchedAt: string,
): Snapshot {
  const complaints = raw.complaints.map(toComplaint);
  const odiFams: [string, string[]][] = complaints.map((c) => [c.odi, c.fams]);
  return {
    version: 1,
    car,
    fetchedAt,
    totals: {
      complaints: complaints.length,
      crashes: complaints.filter((c) => c.crash).length,
      fires: complaints.filter((c) => c.fire).length,
      injuries: complaints.reduce((s, c) => s + c.inj, 0),
      speedNarratives: complaints.filter((c) => c.mph.length).length,
    },
    odiFams,
    complaints,
    recalls: raw.recalls.map(toRecall).filter((r) => CAMPAIGN_RE.test(r.campaign)),
  };
}

/** Same ranking as the E0 evidence groups: crash/fire, a stated speed, a long narrative; then ODI descending. */
export const rank = (c: Complaint) => (c.crash || c.fire ? 2 : 0) + (c.mph.length ? 1 : 0) + (c.long ? 1 : 0);
export const byRank = (a: Complaint, b: Complaint) => rank(b) - rank(a) || b.odi.localeCompare(a.odi);

/** Bundled preset snapshot: all ODIs with families, the top `perFamily` complaints of each family, plus `keep`. */
export function compactSnapshot(full: Snapshot, keep: Iterable<string>, perFamily = 20): Snapshot {
  const keepSet = new Set(keep);
  const byFam = new Map<string, Complaint[]>();
  for (const c of full.complaints) for (const f of c.fams) (byFam.get(f) ?? byFam.set(f, []).get(f)!).push(c);
  const picked = new Set<string>(keepSet);
  for (const list of byFam.values()) for (const c of [...list].sort(byRank).slice(0, perFamily)) picked.add(c.odi);
  return { ...full, complaints: full.complaints.filter((c) => picked.has(c.odi)) };
}

// ---------- index ----------
export type EvidenceIndex = {
  snap: Snapshot;
  famOf: Map<string, string[]>;
  famCount: Map<string, number>;
  byOdi: Map<string, Complaint>;
  /** family → complaints with text, best first */
  ranked: Map<string, Complaint[]>;
  recalls: Map<string, Recall>;
  /** families by complaint count, without UNKNOWN OR OTHER */
  topFams: [string, number][];
};

export function buildIndex(snap: Snapshot): EvidenceIndex {
  const famOf = new Map(snap.odiFams);
  // counted per NHTSA row, in NHTSA order, exactly like E0 (ties in the family ranking keep that order)
  const famCount = new Map<string, number>();
  for (const [, fams] of snap.odiFams) for (const f of fams) famCount.set(f, (famCount.get(f) ?? 0) + 1);
  const byOdi = new Map(snap.complaints.map((c) => [c.odi, c]));
  const ranked = new Map<string, Complaint[]>();
  for (const c of snap.complaints) for (const f of c.fams) (ranked.get(f) ?? ranked.set(f, []).get(f)!).push(c);
  for (const list of ranked.values()) list.sort(byRank);
  const topFams = [...famCount].filter(([f]) => f !== UNKNOWN_FAMILY).sort((a, b) => b[1] - a[1]);
  return { snap, famOf, famCount, byOdi, ranked, recalls: new Map(snap.recalls.map((r) => [r.campaign, r])), topFams };
}

/** A family name as this car knows it (exact, or via the NHTSA component→family map), else null. */
export function knownFamily(ix: EvidenceIndex, name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return null;
  const f = family(name);
  return ix.famCount.has(f) ? f : null;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => x != null).map((x) => String(x).trim()) : []);

function majorityFamily(ix: EvidenceIndex, odis: string[]): string | null {
  const c = new Map<string, number>();
  for (const o of odis) for (const f of ix.famOf.get(o) ?? []) c.set(f, (c.get(f) ?? 0) + 1);
  // ties: the family with more complaints overall wins, then name order, so the result is stable
  return [...c].sort((a, b) => b[1] - a[1] || (ix.famCount.get(b[0]) ?? 0) - (ix.famCount.get(a[0]) ?? 0) || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

export type ShownComplaint = { odi: string; complaint: Complaint | null; addedByHost: boolean };
export type StepCheck = {
  /** "shown": has evidence or a real recall; "hidden": no family could be grounded, the step is not shown */
  status: "shown" | "hidden";
  family: string | null;
  familySource: "recall" | "part" | "majority" | null;
  recall: Recall | null;
  /** owner complaints displayed, cited first, then host top-ups */
  shown: ShownComplaint[];
  /** owner complaints of this family in NHTSA for this car */
  familyTotal: number;
  /** cited numbers that are real complaints of this car but of another family */
  offFamily: string[];
  /** cited numbers that are not complaints of this car (invented, or a campaign in the wrong slot) */
  notFound: string[];
  /** a `part` was declared but lost to the recall family */
  partOverridden: boolean;
  topUps: number;
};

export function checkStep(ix: EvidenceIndex, step: { odi?: unknown; part?: unknown; recall?: unknown }): StepCheck {
  const cited = [...new Set(strings(step.odi))];
  const real = cited.filter((o) => ix.famOf.has(o));
  const notFound = cited.filter((o) => !ix.famOf.has(o));
  const recallId = typeof step.recall === "string" ? step.recall.trim() : "";
  const recall = CAMPAIGN_RE.test(recallId) ? ix.recalls.get(recallId) ?? null : null;
  const part = knownFamily(ix, step.part);

  let fam: string | null = null;
  let source: StepCheck["familySource"] = null;
  if (recall) [fam, source] = [recall.family, "recall"];
  else if (part) [fam, source] = [part, "part"];
  else {
    const m = majorityFamily(ix, real);
    if (m) [fam, source] = [m, "majority"];
  }
  const partOverridden = !!(recall && part && part !== recall.family);
  if (!fam) {
    return { status: "hidden", family: null, familySource: null, recall: null, shown: [], familyTotal: 0, offFamily: real, notFound, partOverridden, topUps: 0 };
  }
  const kept = real.filter((o) => (ix.famOf.get(o) ?? []).includes(fam));
  const offFamily = real.filter((o) => !kept.includes(o));
  const familyTotal = ix.famCount.get(fam) ?? 0;
  const need = Math.min(3, familyTotal);
  const shown: ShownComplaint[] = kept.map((o) => ({ odi: o, complaint: ix.byOdi.get(o) ?? null, addedByHost: false }));
  let topUps = 0;
  if (shown.length < need) {
    for (const c of ix.ranked.get(fam) ?? []) {
      if (shown.length >= need) break;
      if (shown.some((s) => s.odi === c.odi)) continue;
      shown.push({ odi: c.odi, complaint: c, addedByHost: true });
      topUps++;
    }
  }
  const status = shown.length > 0 || recall ? "shown" : "hidden";
  return { status, family: fam, familySource: source, recall, shown, familyTotal, offFamily, notFound, partOverridden, topUps };
}

// ---------- other components that cite numbers (no top-up, R11) ----------
export const LAMPS = ["check_engine", "abs", "airbag", "battery", "oil", "temperature", "tpms", "brake", "stability", "power_steering", "ev_system", "transmission"] as const;
export type Lamp = (typeof LAMPS)[number];
export const LAMP_FAMILIES: Record<Lamp, string[]> = {
  check_engine: ["ENGINE", "FUEL", "POWER TRAIN"],
  abs: ["BRAKES"],
  airbag: ["AIR BAGS", "SEAT BELTS"],
  battery: ["ELECTRICAL SYSTEM"],
  oil: ["ENGINE"],
  temperature: ["ENGINE"],
  tpms: ["TIRES", "WHEELS"],
  brake: ["BRAKES"],
  stability: ["STABILITY", "BRAKES"],
  power_steering: ["STEERING"],
  ev_system: ["ELECTRICAL SYSTEM", "FUEL"],
  transmission: ["POWER TRAIN"],
};

export type CitedCheck = { family: string | null; shown: ShownComplaint[]; recalls: Recall[]; notFound: string[]; offFamily: string[] };

/** DashLamp: only ODIs whose family belongs to the lamp. */
export function checkLamp(ix: EvidenceIndex, lamp: unknown, odi: unknown): CitedCheck {
  const fams = LAMP_FAMILIES[lamp as Lamp] ?? [];
  const cited = [...new Set(strings(odi))];
  const real = cited.filter((o) => ix.famOf.has(o));
  const kept = real.filter((o) => (ix.famOf.get(o) ?? []).some((f) => fams.includes(f)));
  return {
    family: fams[0] ?? null,
    shown: kept.map((o) => ({ odi: o, complaint: ix.byOdi.get(o) ?? null, addedByHost: false })),
    recalls: [],
    notFound: cited.filter((o) => !ix.famOf.has(o)),
    offFamily: real.filter((o) => !kept.includes(o)),
  };
}

/** SymptomBand and WalkAwayRule: one family (a real recall campaign wins, then part, then majority). */
export function checkCited(ix: EvidenceIndex, part: unknown, numbers: unknown): CitedCheck {
  const cited = [...new Set(strings(numbers))];
  const recalls = cited.filter((x) => CAMPAIGN_RE.test(x)).map((x) => ix.recalls.get(x)).filter((r): r is Recall => !!r);
  const odis = cited.filter((x) => !CAMPAIGN_RE.test(x));
  const real = odis.filter((o) => ix.famOf.has(o));
  const fam = recalls[0]?.family ?? knownFamily(ix, part) ?? majorityFamily(ix, real);
  const kept = fam ? real.filter((o) => (ix.famOf.get(o) ?? []).includes(fam)) : [];
  return {
    family: fam,
    shown: kept.map((o) => ({ odi: o, complaint: ix.byOdi.get(o) ?? null, addedByHost: false })),
    recalls: recalls.filter((r) => r.family === fam),
    notFound: cited.filter((x) => (CAMPAIGN_RE.test(x) ? !ix.recalls.has(x) : !ix.famOf.has(x))),
    offFamily: real.filter((o) => !kept.includes(o)),
  };
}

/** A single cited number (RecallTag campaign, Leverage source): real or not. */
export function lookupNumber(ix: EvidenceIndex, n: unknown): { kind: "recall"; recall: Recall } | { kind: "complaint"; odi: string; complaint: Complaint | null } | null {
  const s = String(n ?? "").trim();
  if (CAMPAIGN_RE.test(s)) {
    const r = ix.recalls.get(s);
    return r ? { kind: "recall", recall: r } : null;
  }
  return ix.famOf.has(s) ? { kind: "complaint", odi: s, complaint: ix.byOdi.get(s) ?? null } : null;
}

// ---------- Query tools answered from the index (no model, no network) ----------
export function complaintsByComponent(ix: EvidenceIndex, component: unknown, limit = 25) {
  const f = family(component);
  const rows = (ix.ranked.get(f) ?? []).slice(0, limit).map((c) => ({ odi: c.odi, date: c.date, summary: c.text, mph: c.mph[0] ?? null, crash: c.crash, fire: c.fire }));
  return { total: ix.famCount.get(f) ?? 0, rows };
}
export function recallRows(ix: EvidenceIndex) {
  return { rows: ix.snap.recalls.map((r) => ({ campaign: r.campaign, component: r.component, summary: cut(r.summary, 300), remedy: cut(r.remedy, 200) })) };
}

// ---------- model input (grouped evidence, as in the E0 v2 probe) ----------
export function buildPayload(ix: EvidenceIndex): EvidencePayload {
  const { snap } = ix;
  const groups = [...new Set(snap.recalls.map((r) => r.group))];
  const famList = [...new Set([...groups.map(family), ...ix.topFams.slice(0, 6).map(([f]) => f)])].slice(0, 20);
  const picked = new Set<string>();
  const outGroups = famList.map((f) => {
    const members = (ix.ranked.get(f) ?? []).slice(0, 5);
    for (const c of members) picked.add(c.odi);
    return {
      family: f,
      total: ix.famCount.get(f) ?? 0,
      members: members.map((c) => ({ odi: c.odi, comps: cut(c.comps, 200), crash: c.crash, fire: c.fire, mph: c.mph.slice(0, 6), excerpt: cut(c.text, 300) })),
    };
  });
  const speed = snap.complaints.filter((c) => c.mph.length && !picked.has(c.odi)).sort(byRank).slice(0, 8)
    .map((c) => ({ odi: c.odi, comps: cut(c.comps, 200), mph: c.mph.slice(0, 6), excerpt: cut(c.text, 220) }));
  return {
    car: { year: snap.car.year, make: snap.car.make, model: snap.car.model, vehicleType: snap.car.vehicleType },
    totals: snap.totals,
    share: ix.topFams.slice(0, 10).map(([f, n]) => ({ family: f, complaints: n })),
    recalls: snap.recalls.slice(0, 60).map((r) => ({ campaign: r.campaign, group: cut(r.group, 80), component: cut(r.component, 160), summary: cut(r.summary, 260), consequence: cut(r.consequence, 160) })),
    groups: outGroups,
    speed,
  };
}

/** ODI numbers the model may cite for this payload (used to keep their text in a compact snapshot). */
export const payloadOdis = (p: EvidencePayload): string[] => [...p.groups.flatMap((g) => g.members.map((m) => m.odi)), ...p.speed.map((s) => s.odi)];
