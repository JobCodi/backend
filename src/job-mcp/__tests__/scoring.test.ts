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

  it("penalizes an experience-level mismatch", () => {
    const posting = makePosting({ experienceLevels: ["YEAR_1"] });
    const result = scorePosting(makeCriteria(), posting);
    expect(result).not.toBeNull();
    expect(result?.breakdown.penalty).toBe(40);
    expect(result?.reasons.some((r) => r.kind === "gap" && r.field === "experienceLevel")).toBe(true);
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
