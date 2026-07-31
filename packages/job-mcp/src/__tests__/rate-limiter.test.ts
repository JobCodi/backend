import { describe, expect, it } from "vitest";
import { nextAllowedTime } from "../crawl/rate-limiter.js";

describe("nextAllowedTime", () => {
  it("allows the first request immediately", () => {
    expect(nextAllowedTime(undefined, 1_000, 2_000)).toBe(1_000);
  });

  it("delays a second request until minIntervalMs has elapsed", () => {
    expect(nextAllowedTime(1_000, 1_500, 2_000)).toBe(3_000);
  });

  it("allows immediately once enough time has already passed", () => {
    expect(nextAllowedTime(1_000, 5_000, 2_000)).toBe(5_000);
  });
});
