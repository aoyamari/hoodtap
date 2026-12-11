import { describe, expect, it } from "vitest";
import { BODIES, type Body } from "../../domain/request";
import { ZONES, zoneAt, type Zone } from "./silhouettes";

// Test the zone position mapper (used by both 2D SVG and 3D holo)
describe("holoCar zone positions", () => {
  it("maps every zone for every body type to finite coordinates", () => {
    for (const body of BODIES) {
      for (const zone of ZONES) {
        const [x, y] = zoneAt(body, zone);
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(400);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(150);
      }
    }
  });

  it("engine is in front half, cabin in middle, rear near back", () => {
    for (const body of BODIES) {
      const [ex] = zoneAt(body, "engine");
      const [cx] = zoneAt(body, "cabin");
      const [rx] = zoneAt(body, "rear");
      const [fx] = zoneAt(body, "front");
      expect(ex).toBeGreaterThan(cx); // engine ahead of cabin
      expect(fx).toBeGreaterThan(ex); // front bumper ahead of engine
      expect(rx).toBeLessThan(cx); // rear behind cabin
    }
  });

  it("wheels land at ground level (y ≈ 118)", () => {
    for (const body of BODIES) {
      const [, wy] = zoneAt(body, "wheels");
      expect(wy).toBeGreaterThan(110);
      expect(wy).toBeLessThan(125);
    }
  });
});

// SVG → 3D mapping (mirrors HoloCar3D's svgTo3D)
function svgTo3D(svgX: number, svgY: number): [number, number, number] {
  return [
    (svgX / 400) * 12 - 6,
    (1 - svgY / 150) * 3 - 1.5,
    0,
  ];
}

describe("3D coordinate mapping", () => {
  it("centers the car horizontally (midpoint near 0)", () => {
    const [cx] = svgTo3D(200, 75);
    expect(Math.abs(cx)).toBeLessThan(0.1);
  });

  it("maps ground (y≈118) to roughly -0.9", () => {
    const [, gy] = svgTo3D(200, 118);
    expect(gy).toBeLessThan(-0.8);
    expect(gy).toBeGreaterThan(-1.0);
  });

  it("maps roof (y≈40) to positive y", () => {
    const [, ry] = svgTo3D(200, 40);
    expect(ry).toBeGreaterThan(0.6);
  });

  it("is consistent across all zones and bodies", () => {
    for (const body of BODIES) {
      for (const zone of ZONES) {
        const [sx, sy] = zoneAt(body, zone);
        const [x, y, z] = svgTo3D(sx, sy);
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(z).toBe(0);
      }
    }
  });
});