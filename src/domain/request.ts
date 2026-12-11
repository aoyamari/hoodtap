// The only input /api/generate accepts (R8): structured NHTSA evidence, never free text. The server
// renders the user message from this fixed template, so the endpoint cannot be used as an open LLM proxy.
import { z } from "zod";
import { family } from "./families.ts";

export const VEHICLE_TYPES = ["car", "mpv", "truck"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const BODIES = ["sedan", "suv", "pickup", "minivan", "hatch", "wagon"] as const;
export type Body = (typeof BODIES)[number];
/** vPIC vehicle class → silhouettes the model may pick (R10). */
export const BODY_BY_TYPE: Record<VehicleType, Body[]> = { car: ["sedan", "hatch", "wagon"], mpv: ["suv", "minivan"], truck: ["pickup"] };
export const bodyOptions = (types: readonly VehicleType[]): Body[] => {
  const out = [...new Set(types.flatMap((t) => BODY_BY_TYPE[t] ?? []))];
  return out.length ? out : [...BODIES];
};

export const MAX_REQUEST_BYTES = 96 * 1024;
const CAMPAIGN = z.string().regex(/^\d{2}[VETC][0-9A-Z]{6}$/);
const ODI = z.string().regex(/^\d{7,9}$/);
const text = (max: number) => z.string().max(max);
const count = z.number().int().min(0).max(1_000_000);
const mph = z.array(z.number().int().min(1).max(150)).max(6);

export const PayloadSchema = z.strictObject({
  car: z.strictObject({
    year: z.number().int().min(1950).max(2100),
    make: text(40).min(1),
    model: text(60).min(1),
    vehicleType: z.array(z.enum(VEHICLE_TYPES)).min(1).max(3),
  }),
  totals: z.strictObject({ complaints: count, crashes: count, fires: count, injuries: count, speedNarratives: count }),
  share: z.array(z.strictObject({ family: text(80).min(1), complaints: count })).max(10),
  recalls: z.array(z.strictObject({ campaign: CAMPAIGN, group: text(80), component: text(160), summary: text(260), consequence: text(160) })).max(60),
  groups: z.array(z.strictObject({
    family: text(80).min(1),
    total: count,
    members: z.array(z.strictObject({ odi: ODI, comps: text(200), crash: z.boolean(), fire: z.boolean(), mph, excerpt: text(300) })).max(5),
  })).max(20),
  speed: z.array(z.strictObject({ odi: ODI, comps: text(200), mph, excerpt: text(220) })).max(8),
});
export type EvidencePayload = z.infer<typeof PayloadSchema>;

export type ParseResult = { ok: true; payload: EvidencePayload } | { ok: false; status: 400 | 413; error: string };

/** Validate a raw request body (bytes as text). Size first, then JSON, then the strict schema. */
export function parsePayload(body: string): ParseResult {
  if (new TextEncoder().encode(body).length > MAX_REQUEST_BYTES) return { ok: false, status: 413, error: "request too large" };
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { ok: false, status: 400, error: "body is not JSON" };
  }
  const r = PayloadSchema.safeParse(json);
  if (!r.success) return { ok: false, status: 400, error: "request does not match the evidence schema: " + r.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ") };
  return { ok: true, payload: r.data };
}

/**
 * The user message, byte-stable for a given payload. Same layout as the E0 v2 probe
 * (e0/scripts/probe-input.mjs, grouped), except: the CAR line lists body options from vPIC (R10), and
 * the RECALL GROUPS line lists each group's campaigns (eval run 1 on 11 Dec missed 7/107 groups).
 */
export function renderUserMessage(p: EvidencePayload): string {
  const total = p.totals.complaints;
  const groups = [...new Set(p.recalls.map((r) => r.group))];
  const lines = [
    `CAR: ${p.car.year} ${p.car.make} ${p.car.model} (US market) · body options: ${bodyOptions(p.car.vehicleType).join(", ")}`,
    `TOTALS: complaints ${total} · crashes ${p.totals.crashes} · fires ${p.totals.fires} · injuries ${p.totals.injuries} · narratives stating a speed ${p.totals.speedNarratives}`,
    `COMPONENT SHARE (NHTSA component family | complaints | share of complaints):`,
    ...p.share.map((s) => `- ${s.family} | ${s.complaints} | ${(s.complaints / Math.max(1, total)).toFixed(2)}`),
    `RECALLS (campaign | group | component | summary | consequence):`,
    ...p.recalls.map((r) => `- ${r.campaign} | ${r.group} | ${r.component} | ${r.summary} | ${r.consequence}`),
    `RECALL GROUPS (each needs at least one InspectionStep whose recall is one of its campaigns): ${groups.map((g) => `${g}: ${p.recalls.filter((r) => r.group === g).map((r) => r.campaign).join(", ")}`).join(" ; ")}`,
    `EVIDENCE GROUPS (ODI | components | crash/fire | mph stated | excerpt). A step cites ODI numbers only from the one group whose family matches the step:`,
    ...p.groups.flatMap((g, i) => {
      const recalls = p.recalls.filter((r) => family(r.group) === g.family).map((r) => r.campaign);
      return [
        `[G${i + 1}] family ${g.family} · ${g.total} owner complaints in NHTSA · recalls in this family: ${recalls.join(", ") || "none"}${g.members.length < 3 ? ` · only ${g.members.length} listed: cite all of them, never borrow from another group` : ""}`,
        ...g.members.map((c) => `  - ${c.odi} | ${c.comps} | ${c.crash ? "crash" : ""}${c.fire ? " fire" : ""} | ${c.mph.join("-") || "-"} | ${c.excerpt}`),
      ];
    }),
    `SPEED COMPLAINTS (for the drive phase only):`,
    ...p.speed.map((c) => `  - ${c.odi} | ${c.comps} | ${c.mph.join("-")} | ${c.excerpt}`),
  ];
  return lines.join("\n");
}
