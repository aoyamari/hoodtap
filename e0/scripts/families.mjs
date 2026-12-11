// Component families for the secondary "consistency" metric of (b) and for host sampling.
// Written before any generation. NHTSA complaint components are comma-joined; recall groups are the
// text before the first ":" of the recall Component field.
const MAP = {
  "ENGINE AND ENGINE COOLING": "ENGINE", "ENGINE": "ENGINE",
  "FUEL SYSTEM, GASOLINE": "FUEL", "FUEL SYSTEM, DIESEL": "FUEL", "FUEL SYSTEM": "FUEL", "GASOLINE": "FUEL", "DIESEL": "FUEL",
  "FUEL/PROPULSION SYSTEM": "FUEL", "HYBRID PROPULSION SYSTEM": "FUEL", "ELECTRIC": "FUEL",
  "SERVICE BRAKES, HYDRAULIC": "BRAKES", "SERVICE BRAKES, AIR": "BRAKES", "SERVICE BRAKES": "BRAKES", "HYDRAULIC": "BRAKES", "AIR": "BRAKES", "PARKING BRAKE": "BRAKES",
  "VISIBILITY/WIPER": "VISIBILITY", "VISIBILITY": "VISIBILITY",
  "ELECTRONIC STABILITY CONTROL (ESC)": "STABILITY", "TRACTION CONTROL SYSTEM": "STABILITY",
  "EQUIPMENT ADAPTIVE/MOBILITY": "EQUIPMENT", "EQUIPMENT": "EQUIPMENT",
};
export const family = (name) => { const n = String(name ?? "").trim().toUpperCase(); return MAP[n] ?? n; };
export const complaintFamilies = (components) => new Set(String(components ?? "").split(",").map((s) => family(s)).filter(Boolean));
export const recallGroup = (component) => String(component ?? "").split(":")[0].trim().toUpperCase();
