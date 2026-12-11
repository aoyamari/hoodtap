// Side-view outlines (car faces right) and where each inspection zone sits on them.
import type { Body } from "../../domain/request";

export const ZONES = ["hood", "engine", "front", "rear", "left", "right", "cabin", "dash", "wheels", "underbody", "roof", "battery", "trunk"] as const;
export type Zone = (typeof ZONES)[number];

type Shape = { path: string; wheels: [number, number]; r: number; roof: number; hood: number; rearX: number; frontX: number };
export const SHAPES: Record<Body, Shape> = {
  sedan: { path: "M25,115 L25,92 Q28,84 45,82 L95,80 L122,77 L152,50 L245,48 L287,76 L350,84 Q372,88 375,100 L375,115 Z", wheels: [95, 300], r: 22, roof: 49, hood: 82, rearX: 25, frontX: 375 },
  hatch: { path: "M45,115 L45,90 Q47,62 72,52 L112,46 L232,46 L270,74 L335,84 Q357,88 360,100 L360,115 Z", wheels: [100, 298], r: 22, roof: 47, hood: 80, rearX: 45, frontX: 360 },
  wagon: { path: "M25,115 L25,88 Q27,56 45,50 L245,48 L287,76 L350,84 Q372,88 375,100 L375,115 Z", wheels: [95, 300], r: 22, roof: 49, hood: 82, rearX: 25, frontX: 375 },
  suv: { path: "M30,118 L30,60 Q32,40 50,38 L250,36 L287,68 L355,76 Q374,80 376,96 L376,118 Z", wheels: [100, 300], r: 25, roof: 37, hood: 74, rearX: 30, frontX: 376 },
  minivan: { path: "M25,118 L25,56 Q28,32 55,30 L270,30 Q300,34 330,66 L365,76 Q378,80 378,96 L378,118 Z", wheels: [95, 305], r: 24, roof: 31, hood: 74, rearX: 25, frontX: 378 },
  pickup: { path: "M20,116 L20,72 L162,72 L166,40 L250,38 L287,68 L355,76 Q376,80 378,96 L378,116 Z", wheels: [92, 305], r: 25, roof: 39, hood: 74, rearX: 20, frontX: 378 },
};

export function zoneAt(body: Body, zone: Zone): [number, number] {
  const s = SHAPES[body];
  const [rw, fw] = s.wheels;
  const mid = (rw + fw) / 2;
  switch (zone) {
    case "hood": return [fw + 25, s.hood + 2];
    case "engine": return [fw + 30, s.hood + 16];
    case "battery": return [fw + 12, s.hood + 8];
    case "front": return [s.frontX - 8, 102];
    case "rear": return [s.rearX + 8, 100];
    case "trunk": return [s.rearX + 30, body === "pickup" ? 80 : 86];
    case "roof": return [mid, s.roof + 4];
    case "cabin": return [mid, s.roof + 26];
    case "dash": return [fw - 40, s.hood - 4];
    case "left": return [mid - 45, 98];
    case "right": return [mid + 45, 98];
    case "wheels": return [fw, 118];
    case "underbody": return [mid, 124];
  }
}

/** Thermal-camera "iron" palette: cold purple → magenta → orange → white-hot. */
const STOPS: [number, [number, number, number]][] = [[0, [40, 12, 70]], [0.3, [120, 30, 150]], [0.55, [214, 40, 90]], [0.75, [245, 100, 30]], [0.9, [255, 190, 40]], [1, [255, 248, 200]]];
export function heatColor(t: number): string {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [b, cb] = STOPS[i];
    const [a, ca] = STOPS[i - 1];
    if (x <= b) {
      const k = (x - a) / (b - a);
      return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * k)).join(",")})`;
    }
  }
  return "rgb(255,248,200)";
}
