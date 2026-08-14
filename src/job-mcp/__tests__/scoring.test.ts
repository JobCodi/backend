import { describe, expect, it } from "vitest";
import type { JobPosting, SearchCriteria } from "../../contracts/index.js";
import { scorePosting } from "../scoring.js";

function makeCriteria(overrides: Partial<SearchCriteria> = {}): SearchCriteria {
  return {
    companySizes: ["MID", "LARGE"],
    jobFamily: "DEV",
    roles: ["BACKEND"],
    experienceLevel: "ENTRY",
    regions: ["SEOUL", "GYEONGGI"],
    employmentTypes: ["FULL_TIME"],
    workModes: [],
    workScheduleFlags: [],
    exclusionFlags: [],
    includeStretchJobs: false,
    techStack: ["Java", "Spring", "MySQL"],
    keywords: [],
    excludeKeywords: ["교대근무", "파견"],
    salaryMin: null,
    weights: { techMatch: 30, roleMatch: 30, regionMatch: 20, freshness: 20 },
    ...overrides,
  };
}

function makePosting(overrides: Partial<JobPosting> = {}): JobPosting {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    title: "백엔드 개발자 (신입)",
    companyName: "토스페이먼츠",
    companySize: "MID",
    companySizeInferred: false,
    jobFamily: "DEV",
    roles: ["BACKEND"],
    regionCode: "SEOUL",
    regionDetail: "강남구",
    employmentType: "FULL_TIME",
    experienceLevels: ["ENTRY"],
    experienceRequirementKind: "ENTRY",
    minExperienceYears: null,
    maxExperienceYears: null,
    workModes: [],
    workScheduleFlags: [],
    exclusionFlags: [],
    salaryMin: null,
    salaryMax: null,
    salaryText: "회사 내규에 따름",
    techStack: ["Java", "Spring", "MySQL"],
    url: "https://example.invalid/1",
    postedAt: new Date().toISOString(),
    closesAt: null,
    isRolling: true,
    status: "open",
    sourceId: "saramin",
    alsoFoundOn: [],
    ...overrides,
  };
}

describe("scorePosting", () => {
  it("scores a fully-matching posting near 100 with only match reasons and a caution", () => {
    const result = scorePosting(makeCriteria(), makePosting());
    expect(result).not.toBeNull();
    expect(result?.score).toBeGreaterThanOrEqual(90);
    expect(result?.reasons.length).toBeGreaterThan(0);
    expect(result?.reasons.some((r) => r.kind === "match" && r.field === "techStack")).toBe(true);
    expect(result?.reasons.some((r) => r.kind === "match" && r.field === "regions")).toBe(true);
  });

  it("always returns a non-empty reasons array, even for a poor match", () => {
    const result = scorePosting(
      makeCriteria({ techStack: ["Rust"], regions: ["BUSAN"] }),
      makePosting({ techStack: [], regionCode: "DAEGU", postedAt: null }),
    );
    expect(result).not.toBeNull();
    expect(result?.reasons.length).toBeGreaterThan(0);
  });

  it("drops the posting entirely when 2+ exclude keywords match", () => {
    const posting = makePosting({ techStack: ["Java", "교대근무", "파견"] });
    const result = scorePosting(makeCriteria(), posting);
    expect(result).toBeNull();
  });

  it("applies a caution penalty (not exclusion) for exactly one exclude-keyword match", () => {
    const posting = makePosting({ techStack: ["Java", "Spring", "MySQL", "교대근무"] });
    const withExclusion = scorePosting(makeCriteria(), posting);
    const withoutExclusion = scorePosting(makeCriteria(), makePosting());
    expect(withExclusion).not.toBeNull();
    expect(withExclusion?.breakdown.penalty).toBeGreaterThanOrEqual(25);
    expect((withExclusion?.score ?? 0)).toBeLessThan(withoutExclusion?.score ?? 0);
  });

  it("retains an explicit experience mismatch as a gap when stretch jobs are enabled", () => {
    const posting = makePosting({
      experienceLevels: ["YEAR_3"],
      experienceRequirementKind: "MINIMUM",
      minExperienceYears: 3,
    });
    const result = scorePosting(makeCriteria({ experienceLevel: "YEAR_1", includeStretchJobs: true }), posting);
    expect(result).not.toBeNull();
    expect(result?.breakdown.penalty).toBe(40);
    expect(result?.reasons.some((r) => r.kind === "gap" && r.field === "experienceLevel")).toBe(true);
  });

  it("keeps an overlapping experience range with a match reason", () => {
    const result = scorePosting(
      makeCriteria({ experienceLevel: "YEAR_2" }),
      makePosting({
        experienceLevels: ["YEAR_1", "YEAR_2", "YEAR_3"],
        experienceRequirementKind: "RANGE",
        minExperienceYears: 1,
        maxExperienceYears: 3,
      }),
    );

    expect(result).not.toBeNull();
    expect(result?.reasons.some((r) => r.kind === "match" && r.field === "experienceLevel")).toBe(true);
  });

  it("keeps an ANY experience posting for an entry-level candidate with a match reason", () => {
    const result = scorePosting(
      makeCriteria({ experienceLevel: "ENTRY" }),
      makePosting({ experienceLevels: ["ANY"], experienceRequirementKind: "ANY" }),
    );

    expect(result).not.toBeNull();
    expect(result?.reasons.some((r) => r.kind === "match" && r.field === "experienceLevel")).toBe(true);
  });

  it("excludes an explicit experience mismatch when stretch jobs are disabled", () => {
    const result = scorePosting(
      makeCriteria({ experienceLevel: "ENTRY" }),
      makePosting({ experienceRequirementKind: "MINIMUM", minExperienceYears: 3 }),
    );

    expect(result).toBeNull();
  });

  it("excludes an explicit employment mismatch when stretch jobs are disabled", () => {
    const result = scorePosting(
      makeCriteria({ employmentTypes: ["FULL_TIME"] }),
      makePosting({ employmentType: "CONTRACT" }),
    );

    expect(result).toBeNull();
  });

  it("retains an unspecified employment type with a caution instead of a penalty", () => {
    const result = scorePosting(
      makeCriteria({ employmentTypes: ["FULL_TIME"] }),
      makePosting({ employmentType: null }),
    );

    expect(result).not.toBeNull();
    expect(result?.breakdown.penalty).toBe(0);
    expect(result?.reasons.some((reason) => reason.kind === "caution" && reason.field === "employmentTypes")).toBe(true);
  });

  it("retains an explicit employment mismatch as a gap when stretch jobs are enabled", () => {
    const result = scorePosting(
      makeCriteria({ employmentTypes: ["FULL_TIME"], includeStretchJobs: true }),
      makePosting({ employmentType: "CONTRACT" }),
    );

    expect(result).not.toBeNull();
    expect(result?.breakdown.penalty).toBe(30);
    expect(result?.reasons.some((r) => r.kind === "gap" && r.field === "employmentTypes")).toBe(true);
  });

  it.each(["DISPATCH", "OUTSOURCED_ONSITE", "SHIFT_NIGHT", "RELOCATION"] as const)(
    "always excludes a posting explicitly marked with %s",
    (exclusionFlag) => {
      const result = scorePosting(
        makeCriteria({ exclusionFlags: [exclusionFlag], includeStretchJobs: true }),
        makePosting({ exclusionFlags: [exclusionFlag] }),
      );

      expect(result).toBeNull();
    },
  );

  it("does not exclude a posting with missing exclusion metadata", () => {
    const result = scorePosting(
      makeCriteria({ exclusionFlags: ["DISPATCH"] }),
      makePosting({ exclusionFlags: [] }),
    );

    expect(result).not.toBeNull();
  });

  it("adds a match reason for a requested work mode explicitly present on the posting", () => {
    const result = scorePosting(
      makeCriteria({ workModes: ["HYBRID"] }),
      makePosting({ workModes: ["HYBRID"] }),
    );

    expect(result?.reasons.some((r) => r.kind === "match" && r.field === "workModes")).toBe(true);
  });

  it("adds a caution instead of a penalty when a requested work mode is unspecified", () => {
    const result = scorePosting(
      makeCriteria({ workModes: ["HYBRID"], experienceLevel: "YEAR_1" }),
      makePosting({ workModes: [] }),
    );

    expect(result).not.toBeNull();
    expect(result?.breakdown.penalty).toBe(0);
    expect(result?.reasons.some((r) => r.kind === "caution" && r.field === "workModes")).toBe(true);
  });

  it("treats ANY experience level as unconstrained", () => {
    const result = scorePosting(
      makeCriteria({ experienceLevel: "ANY" }),
      makePosting({ experienceLevels: ["YEAR_1"] }),
    );

    expect(result?.breakdown.penalty).toBe(0);
    expect(result?.reasons.some((r) => r.field === "experienceLevel")).toBe(false);
  });

  it("gives partial credit for adjacent regions", () => {
    const posting = makePosting({ regionCode: "INCHEON" });
    const result = scorePosting(makeCriteria(), posting);
    expect(result?.breakdown.regionMatch).toBe(60);
  });

  it("treats an empty techStack requirement as a full techMatch score", () => {
    const result = scorePosting(makeCriteria({ techStack: [] }), makePosting({ techStack: [] }));
    expect(result?.breakdown.techMatch).toBe(100);
  });

  it("decays freshness roughly linearly toward D+30", () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const result = scorePosting(makeCriteria(), makePosting({ postedAt: thirtyDaysAgo }));
    expect(result?.breakdown.freshness).toBeLessThanOrEqual(5);
  });
});
