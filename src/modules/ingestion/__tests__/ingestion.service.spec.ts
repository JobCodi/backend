import { IngestionService } from "../ingestion.service";
import type { SourceAdapter } from "@jobcodi/job-mcp";

function adapter(id: string): SourceAdapter {
  return {
    id,
    kind: "official-api" as const,
    displayName: id,
    compliance: { termsUrl: null, respectsRobotsTxt: false, requiresOptIn: false, minIntervalMs: 1 },
    isEnabled: () => true,
    disabledReason: () => null,
    search: async () => ({ postings: [], errors: [] }),
  };
}

describe("IngestionService", () => {
  it("includes active configured-site adapters in source status without fetching HTML", async () => {
    const configuredAdapter = {
      ...adapter("site_site-1"),
      kind: "html-crawl" as const,
      displayName: "승인된 예시 채용",
      compliance: { termsUrl: "https://example.com/terms", respectsRobotsTxt: true, requiresOptIn: true, minIntervalMs: 2_000 },
    };
    const jobMcp = {
      createWork24Adapter: () => adapter("work24"),
      createSaraminAdapter: () => adapter("saramin"),
      createJobKoreaAdapter: () => adapter("jobkorea"),
      createJasoseolAdapter: () => adapter("jasoseol"),
      createGreenhouseAdapter: () => adapter("greenhouse"),
      createLeverAdapter: () => adapter("lever"),
      createMockSeedAdapter: () => adapter("mock-seed"),
      describeSource: (source: { readonly id: string; readonly kind: string; readonly displayName: string; isEnabled(): boolean; disabledReason(): string | null; readonly compliance: unknown }) => ({
        id: source.id,
        kind: source.kind,
        displayName: source.displayName,
        enabled: source.isEnabled(),
        disabledReason: source.disabledReason(),
        compliance: source.compliance,
      }),
      normalizePosting: jest.fn(),
      withDedupeKey: jest.fn(),
    };
    const crawlSiteRepo = { find: jest.fn().mockResolvedValue([{ id: "site-1", status: "active" }]) };
    const configuredSiteAdapterFactory = {
      createFor: jest.fn().mockReturnValue([configuredAdapter]),
    };
    const service = new IngestionService(
      jobMcp as never,
      { get: () => "JobCodiBot/test" } as never,
      { getEntityManager: () => ({ persist: jest.fn(), flush: jest.fn() }) } as never,
      crawlSiteRepo as never,
      configuredSiteAdapterFactory as never,
    );

    const sources = await service.listSources();

    expect(sources).toEqual(expect.arrayContaining([expect.objectContaining({ id: "site_site-1", enabled: true })]));
    expect(crawlSiteRepo.find).toHaveBeenCalledWith({ status: "active" }, { populate: ["entryUrls"] });
    expect(configuredSiteAdapterFactory.createFor).toHaveBeenCalledWith([{ id: "site-1", status: "active" }]);
  });

  it("uses one collection timestamp for skipped, successful, partial, and failed source summaries", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-08-10T01:02:03.456Z"));
    const successful = adapter("work24");
    const successfulProjection = jest.fn(() => ({ searchTerms: ["백엔드"], regions: ["SEOUL"] }));
    successful.retrievalProjection = successfulProjection;
    const partial = {
      ...adapter("saramin"),
      search: async () => ({ postings: [], errors: [{ stage: "fetch" as const, message: "provider detail" }] }),
    };
    const failedProjection = jest.fn(() => ({ searchTerms: ["백엔드"], regions: [] }));
    const failed = {
      ...adapter("jobkorea"),
      retrievalProjection: failedProjection,
      search: async () => { throw new Error("secret provider failure"); },
    };
    const skippedProjection = jest.fn(() => ({ searchTerms: ["비공개"], regions: [] }));
    const skipped = {
      ...adapter("jasoseol"),
      isEnabled: () => false,
      disabledReason: () => "설정에서 비활성화되었습니다.",
      retrievalProjection: skippedProjection,
    };
    const jobMcp = {
      createWork24Adapter: () => successful,
      createSaraminAdapter: () => partial,
      createJobKoreaAdapter: () => failed,
      createJasoseolAdapter: () => skipped,
      createGreenhouseAdapter: () => adapter("greenhouse"),
      createLeverAdapter: () => adapter("lever"),
      createMockSeedAdapter: () => adapter("mock-seed"),
      normalizePosting: jest.fn(),
      withDedupeKey: jest.fn(),
    };
    const entityManager = { persist: jest.fn(), flush: jest.fn() };
    const service = new IngestionService(
      jobMcp as never,
      { get: () => "JobCodiBot/test" } as never,
      { getEntityManager: () => entityManager } as never,
      { find: jest.fn().mockImplementation(async () => {
        jest.setSystemTime(new Date("2026-08-10T02:00:00.000Z"));
        return [];
      }) } as never,
      { createFor: () => [] } as never,
    );

    try {
      const outcome = await service.collectFor({} as never);

      expect(outcome.sourceSummary).toHaveLength(7);
      expect(outcome.sourceSummary.map((entry) => entry.attemptedAt)).toEqual(
        Array.from({ length: 7 }, () => "2026-08-10T01:02:03.456Z"),
      );
      expect(outcome.sourceSummary).toEqual(expect.arrayContaining([
        expect.objectContaining({ sourceId: "jasoseol", status: "skipped" }),
        expect.objectContaining({ sourceId: "work24", status: "succeeded" }),
        expect.objectContaining({ sourceId: "saramin", status: "partial" }),
        expect.objectContaining({ sourceId: "jobkorea", status: "failed" }),
      ]));
      expect(outcome.sourceSummary).toEqual(expect.arrayContaining([
        expect.objectContaining({
          sourceId: "work24",
          retrievalProjection: { searchTerms: ["백엔드"], regions: ["SEOUL"] },
        }),
        expect.objectContaining({
          sourceId: "jobkorea",
          retrievalProjection: { searchTerms: ["백엔드"], regions: [] },
        }),
      ]));
      expect(outcome.sourceSummary.find((entry) => entry.sourceId === "saramin")).not.toHaveProperty("retrievalProjection");
      expect(outcome.sourceSummary.find((entry) => entry.sourceId === "jasoseol")).not.toHaveProperty("retrievalProjection");
      expect(successfulProjection).toHaveBeenCalledTimes(1);
      expect(failedProjection).toHaveBeenCalledTimes(1);
      expect(skippedProjection).not.toHaveBeenCalled();
      expect(outcome.sourceSummary).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ errors: expect.anything() }),
        expect.objectContaining({ query: expect.anything() }),
        expect.objectContaining({ requestUrl: expect.anything() }),
        expect.objectContaining({ credentials: expect.anything() }),
      ]));
    } finally {
      jest.useRealTimers();
    }
  });
});
