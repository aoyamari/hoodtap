import { describe, expect, it } from "vitest";
import { carName, readable } from "./context";

describe("display helpers", () => {
  it("names cars the way people write them", () => {
    expect(carName(2015, "HONDA", "CR-V")).toBe("2015 Honda CR-V");
    expect(carName(2015, "CHEVROLET", "SILVERADO 1500")).toBe("2015 Chevrolet Silverado 1500");
    expect(carName(2018, "TESLA", "MODEL 3")).toBe("2018 Tesla Model 3");
    expect(carName(2017, "CHEVROLET", "BOLT EV")).toBe("2017 Chevrolet Bolt EV");
  });
  it("turns ALL-CAPS narratives into sentence case without changing words", () => {
    expect(readable("THE ABS LIGHT CAME ON AT 45 MPH. I PULLED OVER.")).toBe("The ABS light came on at 45 MPH. I pulled over.");
    const mixed = "Car stalled on the highway.";
    expect(readable(mixed)).toBe(mixed);
    const caps = "TL* THE CONTACT OWNS A 2015 HONDA CR-V. EVERYTIME THE VEHICLE WAS STARTED";
    expect(readable(caps).toLowerCase()).toBe(caps.toLowerCase());
  });
});
