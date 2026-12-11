// NHTSA component → family names, ported unchanged from e0/scripts/families.mjs (frozen before E0).
// Complaint components are comma-joined; a recall's group is the text before the first ":".
const FAMILY_MAP: Record<string, string> = {
  "ENGINE AND ENGINE COOLING": "ENGINE", ENGINE: "ENGINE",
  "FUEL SYSTEM, GASOLINE": "FUEL", "FUEL SYSTEM, DIESEL": "FUEL", "FUEL SYSTEM": "FUEL", GASOLINE: "FUEL", DIESEL: "FUEL",
  "FUEL/PROPULSION SYSTEM": "FUEL", "HYBRID PROPULSION SYSTEM": "FUEL", ELECTRIC: "FUEL",
  "SERVICE BRAKES, HYDRAULIC": "BRAKES", "SERVICE BRAKES, AIR": "BRAKES", "SERVICE BRAKES": "BRAKES", HYDRAULIC: "BRAKES", AIR: "BRAKES", "PARKING BRAKE": "BRAKES",
  "VISIBILITY/WIPER": "VISIBILITY", VISIBILITY: "VISIBILITY",
  "ELECTRONIC STABILITY CONTROL (ESC)": "STABILITY", "TRACTION CONTROL SYSTEM": "STABILITY",
  "EQUIPMENT ADAPTIVE/MOBILITY": "EQUIPMENT", EQUIPMENT: "EQUIPMENT",
};
export const UNKNOWN_FAMILY = "UNKNOWN OR OTHER";
export const family = (name: unknown): string => {
  const n = String(name ?? "").trim().toUpperCase();
  return FAMILY_MAP[n] ?? n;
};
export const complaintFamilies = (components: unknown): string[] =>
  [...new Set(String(components ?? "").split(",").map(family).filter(Boolean))];
export const recallGroup = (component: unknown): string => String(component ?? "").split(":")[0].trim().toUpperCase();

