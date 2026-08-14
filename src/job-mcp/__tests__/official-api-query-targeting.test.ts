import { afterEach, describe, expect, it, vi } from "vitest";
import { createSaraminAdapter } from "../adapters/saramin.adapter.js";
import { createWork24Adapter } from "../adapters/work24.adapter.js";
import { createMockSeedAdapter } from "../adapters/mock-seed.adapter.js";
import { sourceQueryTerms } from "../../contracts/index.js";
import type { FetchContext, NormalizedQuery } from "../types.js";

const ctx: FetchContext = {
  signal: new AbortController().signal,
  maxResults: 20,
  userAgent: "JobCodiBot/test",
};

const backendQuery: NormalizedQuery = {
  jobFamily: "DEV",
  roles: ["BACKEND"],
  companySizes: [],
  regions: ["SEOUL"],
  employmentTypes: [],
  experienceLevel: "ENTRY",
  techStack: ["Node.js"],
  keywords: ["B2B"],
  excludeKeywords: [],
  salaryMin: null,
  selectedCrawlSites: ["work24", "saramin"],
};

afterEach(() => {
  delete process.env["INGEST_WORK24_API_KEY"];
  delete process.env["INGEST_SARAMIN_API_KEY"];
});

describe("공식 API 조건 기반 수집 검색어", () => {
  it("공개 수집 투영에는 Work24와 Saramin의 실제 검색 조건만 포함한다", () => {
    const work24Projection = createWork24Adapter().retrievalProjection?.(backendQuery);
    const saraminProjection = createSaraminAdapter().retrievalProjection?.(backendQuery);

    expect(work24Projection).toEqual({
      searchTerms: sourceQueryTerms(backendQuery),
      regions: backendQuery.regions,
    });
    expect(saraminProjection).toEqual({
      searchTerms: sourceQueryTerms(backendQuery),
      regions: [],
    });
    expect(work24Projection).not.toHaveProperty("requestUrl");
    expect(work24Projection).not.toHaveProperty("authKey");
    expect(saraminProjection).not.toHaveProperty("access-key");
    expect(createMockSeedAdapter()).not.toHaveProperty("retrievalProjection");
  });

  it("Work24 요청은 역할 taxonomy와 사용자가 지정한 검색어를 keyword에 함께 넣는다", async () => {
    process.env["INGEST_WORK24_API_KEY"] = "test-work24-key";
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ wanted: { list: [] } }));
    const adapter = createWork24Adapter({ fetchImpl: fetchImpl as typeof fetch });

    await adapter.search(backendQuery, ctx);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get("keyword")).toContain("백엔드");
    expect(requestUrl.searchParams.get("keyword")).toContain("B2B");
    expect(requestUrl.searchParams.get("keyword")).toContain("Node.js");
    expect(requestUrl.searchParams.get("region")).toBe("SEOUL");
  });

  it("Saramin 요청은 역할 taxonomy와 사용자가 지정한 검색어를 keywords에 함께 넣는다", async () => {
    process.env["INGEST_SARAMIN_API_KEY"] = "test-saramin-key";
    const fetchImpl = vi.fn().mockResolvedValue(Response.json({ jobs: { job: [] } }));
    const adapter = createSaraminAdapter({ fetchImpl: fetchImpl as typeof fetch });

    await adapter.search(backendQuery, ctx);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get("keywords")).toContain("백엔드");
    expect(requestUrl.searchParams.get("keywords")).toContain("B2B");
    expect(requestUrl.searchParams.get("keywords")).toContain("Node.js");
  });

  it.each([
    [
      "Work24",
      "INGEST_WORK24_API_KEY",
      "test-work24-key",
      "keyword",
      createWork24Adapter,
      { wanted: { list: [] } },
      "백엔드 서버 개발 백엔드 개발 server backend B2B Node.js",
    ],
    [
      "Saramin",
      "INGEST_SARAMIN_API_KEY",
      "test-saramin-key",
      "keywords",
      createSaraminAdapter,
      { jobs: { job: [] } },
      "백엔드,서버 개발,백엔드 개발,server,backend,B2B,Node.js",
    ],
  ] as const)("%s 요청은 중복 제거된 하나의 검색어 집합만 사용한다", async (_name, keyName, key, parameter, factory, body, expected) => {
    process.env[keyName] = key;
    const fetchImpl = vi.fn().mockResolvedValue(Response.json(body));
    const adapter = factory({ fetchImpl: fetchImpl as typeof fetch });

    await adapter.search({ ...backendQuery, keywords: ["백엔드", "B2B", "B2B"], techStack: ["Node.js", "Node.js"] }, ctx);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const keyword = new URL(String(fetchImpl.mock.calls[0]?.[0])).searchParams.get(parameter) ?? "";
    expect(keyword).toBe(expected);
  });
});
