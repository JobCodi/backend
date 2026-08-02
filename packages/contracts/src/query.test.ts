import { describe, expect, it } from "vitest";
import { countBand, COUNT_BAND_HEALTHY_MAX, COUNT_BAND_NARROW_MAX } from "./query.js";

describe("countBand", () => {
  it("classifies the narrow band inclusively", () => {
    expect(countBand(0)).toBe("too_narrow");
    expect(countBand(COUNT_BAND_NARROW_MAX)).toBe("too_narrow");
  });

  it("classifies the healthy band", () => {
    expect(countBand(COUNT_BAND_NARROW_MAX + 1)).toBe("healthy");
    expect(countBand(COUNT_BAND_HEALTHY_MAX)).toBe("healthy");
  });

  it("classifies the too-broad band", () => {
    expect(countBand(COUNT_BAND_HEALTHY_MAX + 1)).toBe("too_broad");
  });
});
