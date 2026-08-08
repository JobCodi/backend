import { afterEach, describe, expect, it, vi } from "vitest";
import { createJobKoreaAdapter } from "../adapters/korean-job-sites.adapter.js";

const context = { signal: AbortSignal.timeout(1000), maxResults: 10, userAgent: "JobCodiBot/1.0 (+https://jobcodi.example/bot)" };
const query = { roles: [], companySizes: [], regions: [], employmentTypes: [], techStack: [], keywords: [], excludeKeywords: [], selectedCrawlSites: ["jobkorea"] };

describe("JobKorea opt-in adapter", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("stays disabled until an operator enables the crawler", () => {
    vi.stubEnv("INGEST_JOBKOREA_CRAWL_ENABLED", "false");
    expect(createJobKoreaAdapter().isEnabled()).toBe(false);
  });

  it("normalizes public listing rows only when opted in", async () => {
    vi.stubEnv("INGEST_JOBKOREA_CRAWL_ENABLED", "true");
    const adapter = createJobKoreaAdapter({ fetchImpl: vi.fn().mockResolvedValue(new Response(`
      <table><tr><td class="tplCo"><a>잡코디</a></td><td><a class="link normalLog" href="/Recruit/GI_Read/123">백엔드 개발자</a>${"긴 목록 설명 ".repeat(30)}</td></tr></table>
    `)) as never });
    const result = await adapter.search(query, context);
    expect(result.errors).toEqual([]);
    expect(result.postings).toEqual([expect.objectContaining({ sourceKey: "123", companyName: "잡코디", title: "백엔드 개발자" })]);
    expect(result.postings[0]?.regionText?.length ?? 0).toBeLessThanOrEqual(128);
  });
});
