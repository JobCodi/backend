import { afterEach, describe, expect, it, vi } from "vitest";
import { queryFromCriteria, type SearchCriteria } from "../../contracts/index.js";
import { createMockSeedAdapter } from "../adapters/mock-seed.adapter.js";

const criteria: SearchCriteria = {
  companySizes: ["MID", "LARGE"],
  jobFamily: "DEV",
  roles: ["BACKEND"],
  experienceLevel: "ENTRY",
  regions: ["SEOUL"],
  employmentTypes: ["FULL_TIME"],
  workModes: [],
  workScheduleFlags: [],
  exclusionFlags: [],
  includeStretchJobs: false,
  techStack: ["Java", "Spring"],
  keywords: [],
  excludeKeywords: [],
  salaryMin: null,
  weights: { techMatch: 30, roleMatch: 30, regionMatch: 20, freshness: 20 },
};

function ctx() {
  return { signal: new AbortController().signal, maxResults: 50, userAgent: "test" };
}

describe("createMockSeedAdapter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is enabled by default outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("INGEST_MOCK_ENABLED", "");
    const adapter = createMockSeedAdapter();
    expect(adapter.isEnabled()).toBe(true);
    expect(adapter.disabledReason()).toBeNull();
  });

  it("is disabled in production unless explicitly enabled", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("INGEST_MOCK_ENABLED", "");
    const adapter = createMockSeedAdapter();
    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("production");
  });

  it("produces a deterministic, non-empty result shaped by the query", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const adapter = createMockSeedAdapter();
    const query = queryFromCriteria(criteria);
    const first = await adapter.search(query, ctx());
    const second = await adapter.search(query, ctx());

    expect(first.postings.length).toBeGreaterThan(0);
    expect(first.postings.map((p) => p.sourceKey)).toEqual(second.postings.map((p) => p.sourceKey));
    expect(first.postings.every((p) => p.title.length > 0 && p.companyName.length > 0)).toBe(true);
  });
});
