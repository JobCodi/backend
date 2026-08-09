import { describe, expect, it } from "vitest";
import {
  criteriaWeightsSchema,
  goalInputSchema,
  jobFeedItemSchema,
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
  minExperienceYears: null,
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
});
