import { IngestionService } from "../ingestion.service";

function adapter(id: string) {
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
});
