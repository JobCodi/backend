import { describe, expect, it } from "vitest";
import {
  criteriaWeightsSchema,
  goalInputSchema,
  jobFeedItemSchema,
  jobPostingSchema,
  retrievalProjectionSchema,
  searchCriteriaSchema,
  sourceSummaryEntrySchema,
} from "./index.js";

const validGoalInput = {
  companySizes: ["MID"],
  jobFamily: "DEV",
  roles: ["BACKEND"],
  experienceLevel: "ENTRY",
  regions: ["SEOUL"],
  employmentTypes: ["FULL_TIME"],
  targetStartAt: "WITHIN_3M",
};

const validPosting = {
  id: "018f1ab2-3b5d-7c9e-8f01-123456789abc",
  title: "백엔드 개발자",
  companyName: "JobCodi",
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
  salaryText: null,
  techStack: ["Java", "Spring"],
  url: "https://careers.example.com/jobs/1",
  postedAt: "2026-07-31T00:00:00.000Z",
  closesAt: null,
  isRolling: true,
  status: "open",
  sourceId: "greenhouse",
  alsoFoundOn: [],
};

describe("job aggregator contracts", () => {
  it("parses a legacy posting and supplies refined-condition defaults", () => {
    const legacyPosting: Record<string, unknown> = { ...validPosting };
    delete legacyPosting.experienceRequirementKind;
    delete legacyPosting.maxExperienceYears;
    delete legacyPosting.workModes;
    delete legacyPosting.workScheduleFlags;
    delete legacyPosting.exclusionFlags;
    const result = jobPostingSchema.safeParse(legacyPosting);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.experienceRequirementKind).toBe("UNSPECIFIED");
      expect(result.data.maxExperienceYears).toBeNull();
      expect(result.data.workModes).toEqual([]);
      expect(result.data.workScheduleFlags).toEqual([]);
      expect(result.data.exclusionFlags).toEqual([]);
    }
  });

  it("parses legacy condition codes and supplies refined-condition defaults", () => {
    const result = goalInputSchema.safeParse({
      ...validGoalInput,
      experienceLevel: "JUNIOR",
      employmentTypes: ["INTERN", "TEMP"],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.experienceLevel).toBe("YEAR_1");
      expect(result.data.employmentTypes).toEqual(["EXPERIENCE_INTERN", "CONTRACT"]);
      expect(result.data.workModes).toEqual([]);
      expect(result.data.workScheduleFlags).toEqual([]);
      expect(result.data.exclusionFlags).toEqual([]);
      expect(result.data.includeStretchJobs).toBe(false);
    }
  });

  it("rejects more than sixteen refined multi-select values", () => {
    const result = goalInputSchema.safeParse({
      ...validGoalInput,
      workModes: Array.from({ length: 17 }, () => "ONSITE"),
    });

    expect(result.success).toBe(false);
  });
  it("rejects roles outside the selected job family", () => {
    const result = goalInputSchema.safeParse({
      ...validGoalInput,
      roles: ["PRODUCT_MANAGER"],
    });

    expect(result.success).toBe(false);
  });

  it("rejects a search criteria payload with more than fifteen tech stack entries", () => {
    const result = searchCriteriaSchema.safeParse({
      ...validGoalInput,
      techStack: Array.from({ length: 16 }, (_, index) => `skill-${index}`),
      keywords: [],
      excludeKeywords: [],
      salaryMin: null,
      weights: { techMatch: 30, roleMatch: 30, regionMatch: 20, freshness: 20 },
    });

    expect(result.success).toBe(false);
  });

  it("rejects scoring weights that do not add up to one hundred", () => {
    const result = criteriaWeightsSchema.safeParse({
      techMatch: 30,
      roleMatch: 30,
      regionMatch: 20,
      freshness: 10,
    });

    expect(result.success).toBe(false);
  });

  it("preserves server-owned score contribution values on a feed item", () => {
    const result = jobFeedItemSchema.safeParse({
      id: "018f1ab2-3b5d-7c9e-8f01-123456789abd",
      rank: 1,
      score: 92,
      scoreBreakdown: { techMatch: 80, roleMatch: 100, regionMatch: 60, freshness: 90, penalty: 25 },
      reasons: [{ kind: "match", text: "직무가 일치합니다." }],
      preference: "none",
      posting: validPosting,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.scoreBreakdown).toEqual({ techMatch: 80, roleMatch: 100, regionMatch: 60, freshness: 90, penalty: 25 });
    }
  });

  it("rejects a scored feed item without a human-readable match reason", () => {
    const result = jobFeedItemSchema.safeParse({
      id: "018f1ab2-3b5d-7c9e-8f01-123456789abd",
      rank: 1,
      score: 92,
      reasons: [],
      preference: "none",
      posting: validPosting,
    });

    expect(result.success).toBe(false);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/relative-job",
    "not a URL",
  ])("rejects non-HTTP(S) posting URL: %s", (url) => {
    const result = jobFeedItemSchema.safeParse({
      id: "018f1ab2-3b5d-7c9e-8f01-123456789abd",
      rank: 1,
      score: 92,
      reasons: [{ kind: "match", text: "직무가 일치합니다." }],
      preference: "none",
      posting: { ...validPosting, url },
    });

    expect(result.success).toBe(false);
  });

  it("accepts only an ISO datetime for a source collection attempt", () => {
    const entry = {
      sourceId: "work24",
      kind: "official-api",
      displayName: "고용24",
      status: "succeeded",
      fetched: 3,
      skipReason: null,
    };

    expect(sourceSummaryEntrySchema.safeParse({
      ...entry,
      attemptedAt: "2026-08-10T01:02:03.456Z",
    }).success).toBe(true);
    expect(sourceSummaryEntrySchema.safeParse({
      ...entry,
      attemptedAt: "2026-08-10 01:02:03",
    }).success).toBe(false);
    expect(sourceSummaryEntrySchema.safeParse(entry).success).toBe(false);
  });

  it("allows only public-safe retrieval projection fields on a source summary", () => {
    const entry = {
      sourceId: "work24",
      kind: "official-api",
      displayName: "고용24",
      status: "succeeded",
      fetched: 3,
      skipReason: null,
      attemptedAt: "2026-08-10T01:02:03.456Z",
      retrievalProjection: {
        searchTerms: ["백엔드", "Node.js"],
        regions: ["SEOUL"],
      },
    };

    expect(sourceSummaryEntrySchema.safeParse(entry).success).toBe(true);
    expect(retrievalProjectionSchema.safeParse({
      ...entry.retrievalProjection,
      requestUrl: "https://provider.example/jobs?access-key=secret",
    }).success).toBe(false);
    expect(sourceSummaryEntrySchema.safeParse({
      ...entry,
      credentials: { accessKey: "secret" },
    }).success).toBe(false);
    expect(sourceSummaryEntrySchema.safeParse({
      ...entry,
      authKey: "secret",
    }).success).toBe(false);
  });
});
