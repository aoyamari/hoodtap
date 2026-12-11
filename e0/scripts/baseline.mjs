// Baseline for (a): the 12 physical items of the iSeeCars used-car inspection checklist (PDF,
// blog.iseecars.com/wp-content/uploads/2017/03/iSeeCars.com-Used-Car-Inspection-Checklist.pdf).
// A recall group counts as "mentioned" when any of its keywords appears in any item. Generous on
// purpose: "wheel" matches "wheel wells" and "power" matches power windows.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { recallGroup } from "./families.mjs";
const ITEMS = [
  "VIN verification: VIN plate on the dash matches title and registration",
  "Rust: rust or covered rust, especially the wheel wells and under the car",
  "Tires: penny tread test, cracks or bulges in the tires",
  "Fluid leaks: leaking fluids under the car, splattered fluids under the hood, engine or transmission leaks",
  "Body: gaps between body panels, doors, hood, fenders and trunk even and aligned",
  "Belts/hoses: consistent finish, supple, no cracks",
  "Oil: dipstick, not foamy, not black or gritty",
  "Transmission fluid: red or pinkish, not burnt",
  "Coolant: visible, green, never brown (engine cool)",
  "Power components: power windows, seats and locks operate smoothly",
  "Interior: moisture or mildew smell, drooping headliner, upholstery, seatbelts operate smoothly",
  "Glass: windshield cracks, chips, pitting; side and rear windows",
].join(" | ").toLowerCase();
export const KEYWORDS = {
  "AIR BAGS": ["air bag", "airbag"],
  "SERVICE BRAKES": ["brake"], "SERVICE BRAKES, HYDRAULIC": ["brake", "brake fluid"], "PARKING BRAKE": ["brake"],
  "ELECTRICAL SYSTEM": ["electric", "wiring", "battery", "power windows", "power components"],
  "ENGINE": ["engine", "oil", "coolant", "belt", "hose"], "ENGINE AND ENGINE COOLING": ["engine", "oil", "coolant", "belt", "hose"],
  "FUEL SYSTEM, GASOLINE": ["fuel", "fluid leak", "leaking fluids"], "FUEL SYSTEM, DIESEL": ["fuel", "fluid leak", "leaking fluids"],
  "POWER TRAIN": ["transmission", "shift", "drive shaft", "axle"],
  "STEERING": ["steering"], "SUSPENSION": ["suspension", "shock", "strut", "control arm", "spring"],
  "LATCHES/LOCKS/LINKAGES": ["latch", "lock", "door", "hood", "trunk"],
  "SEAT BELTS": ["seatbelt", "seat belt"], "SEATS": ["seat"],
  "STRUCTURE": ["rust", "frame", "body", "panel"],
  "VISIBILITY": ["glass", "windshield", "window", "wiper", "mirror", "sunroof"],
  "EXTERIOR LIGHTING": ["light", "lamp", "headlight"],
  "TIRES": ["tire"], "WHEELS": ["wheel"],
  "EQUIPMENT": ["equipment", "jack", "spare"], "EQUIPMENT ADAPTIVE/MOBILITY": ["adaptive", "mobility"],
  "FORWARD COLLISION AVOIDANCE": ["collision", "sensor", "camera"], "BACK OVER PREVENTION": ["backup camera", "rear camera", "camera"],
  "ELECTRONIC STABILITY CONTROL (ESC)": ["stability", "traction"], "VEHICLE SPEED CONTROL": ["cruise", "accelerator", "throttle", "speed control"],
  "TRAILER HITCHES": ["hitch", "trailer"],
};
let total = 0, hit = 0; const missing = new Map(), unknown = new Set(), per = {};
for (const f of readdirSync("data").filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort()) {
  const d = JSON.parse(readFileSync("data/" + f));
  const groups = [...new Set(d.recalls.map((r) => recallGroup(r.Component)))];
  let h = 0;
  for (const g of groups) {
    const kw = KEYWORDS[g]; if (!kw) unknown.add(g);
    const ok = (kw ?? []).some((k) => ITEMS.includes(k));
    total++; if (ok) { hit++; h++; } else missing.set(g, (missing.get(g) ?? 0) + 1);
  }
  per[f.replace(".json", "")] = `${h}/${groups.length}`;
}
const out = { mentioned: `${hit}/${total}`, rate: +(hit / total).toFixed(3), citesRecallNumber: 0, notMentioned: Object.fromEntries(missing), unknownGroups: [...unknown], per };
writeFileSync("baseline-result.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
