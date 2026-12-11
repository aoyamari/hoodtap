import { describe, expect, it } from "vitest";
import { BODIES, type Body } from "../../domain/request";
import { ZONES, type Zone } from "./silhouettes";
import { holoZonePosition } from "./HoloCar3D";

describe("holoZonePosition (3D blueprint coords, metres, car faces +X)", () => {
  it("maps every zone for every body type to finite coordinates", () => {
    for (const body of BODIES) {
      for (const zone of ZONES) {
        const [x, y, z] = holoZonePosition(body, zone);
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(Number.isFinite(z)).toBe(true);
      }
    }
  });

  it("engine is in front half, cabin in middle, rear near back", () => {
    for (const body of BODIES) {
      const [ex] = holoZonePosition(body, "engine");
      const [cx] = holoZonePosition(body, "cabin");
      const [rx] = holoZonePosition(body, "rear");
      const [fx] = holoZonePosition(body, "front");
      expect(ex).toBeGreaterThan(cx); // engine ahead of cabin
      expect(fx).toBeGreaterThan(ex); // front bumper ahead of engine
      expect(rx).toBeLessThan(cx); // rear behind cabin
    }
  });

  it("wheels land near ground level (~0.33-0.4m for wheel radius)", () => {
    for (const body of BODIES) {
      const [, wy] = holoZonePosition(body, "wheels");
      expect(wy).toBeGreaterThan(0.25);
      expect(wy).toBeLessThan(0.5);
    }
  });

  it("roof is the highest beacon, underbody the lowest", () => {
    for (const body of BODIES) {
      const [, roofY] = holoZonePosition(body, "roof");
      const [, ubY] = holoZonePosition(body, "underbody");
      expect(roofY).toBeGreaterThan(1.4);
      expect(ubY).toBeLessThan(0.2);
      expect(roofY).toBeGreaterThan(ubY);
    }
  });

  it("left is on negative Z side, right on positive Z", () => {
    for (const body of BODIES) {
      const [, , lz] = holoZonePosition(body, "left");
      const [, , rz] = holoZonePosition(body, "right");
      expect(lz).toBeLessThan(-0.5);
      expect(rz).toBeGreaterThan(0.5);
    }
  });

  it("all beacons stay within reasonable bounds for all bodies", () => {
    for (const body of BODIES) {
      for (const zone of ZONES) {
        const [x, y, z] = holoZonePosition(body, zone);
        expect(Math.abs(x)).toBeLessThan(4);
        expect(y).toBeGreaterThan(-0.1);
        expect(y).toBeLessThan(2.5);
        expect(Math.abs(z)).toBeLessThan(1.5);
      }
    }
  });
});