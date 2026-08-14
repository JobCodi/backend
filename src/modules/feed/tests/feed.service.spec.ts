import { FeedService } from "../feed.service";

const FEED_PAGE = { cursor: null, limit: 20, sort: "score" as const, minScore: 0, preference: "all" as const };

function createFailedCollectionService(options: { readonly parseError?: Error; readonly residentCount?: number } = {}) {
  const feed = {
    id: "feed-1",
    status: "collecting",
    criteria: { version: 1, payload: {} },
    sourceSummary: [],
    generatedAt: null,
    createdAt: new Date("2026-08-11T00:00:00.000Z"),
    session: { id: "session-1", status: "collecting", ownerUserId: null },
  };
  const entityManager = { persist: jest.fn(), remove: jest.fn(), flush: jest.fn().mockResolvedValue(undefined) };
  const feedRepo = {
    findOne: jest.fn().mockResolvedValue(feed),
    getEntityManager: jest.fn().mockReturnValue(entityManager),
  };
  const itemRepo = {
    find: jest.fn().mockResolvedValue([]),
    getEntityManager: jest.fn().mockReturnValue(entityManager),
  };
  const ingestionService = {
    collectFor: jest.fn().mockResolvedValue({
      sourceSummary: [{
        sourceId: "provider-1",
        kind: "official-api",
        displayName: "제공자",
        status: "failed",
        fetched: 0,
        skipReason: null,
        attemptedAt: "2026-08-11T00:00:00.000Z",
      }],
      normalizedBySource: new Map(),
    }),
    listSources: jest.fn().mockResolvedValue([]),
  };
  const service = new FeedService(
    feedRepo as never,
    itemRepo as never,
    {} as never,
    {} as never,
    {
      count: jest.fn().mockResolvedValue(options.residentCount ?? 0),
      findAllMatching: jest.fn().mockResolvedValue([]),
      findByDedupeKeys: jest.fn().mockResolvedValue([]),
      upsertNormalized: jest.fn(),
    } as never,
    ingestionService as never,
    {
      searchCriteriaSchema: { parse: jest.fn(() => {
        if (options.parseError !== undefined) {
          throw options.parseError;
        }
        return { selectedCrawlSites: [] };
      }) },
      queryFromCriteria: jest.fn().mockReturnValue({}),
    } as never,
    { groupByDedupeKey: jest.fn().mockReturnValue([]) } as never,
    {} as never,
  );

  return { service, feed, entityManager };
}

describe("FeedService.startCollection", () => {
  it("coalesces duplicate scheduling requests for the same feed", async () => {
    let release: (() => void) | undefined;
    const collection = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = new FeedService({} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    const runCollection = jest
      .spyOn(service as unknown as { runCollection(feedId: string): Promise<void> }, "runCollection")
      .mockImplementation(async () => collection);

    service.startCollection("feed-1");
    service.startCollection("feed-1");

    expect(runCollection).toHaveBeenCalledTimes(1);
    release?.();
    await collection;
  });
});

describe("FeedService failed feed response", () => {
  it("legacy failed feed with no generatedAt returns the persisted createdAt consistently", async () => {
    const { service, feed } = createFailedCollectionService();
    feed.status = "failed";

    const first = await service.getFeed("session-1", FEED_PAGE);
    const second = await service.getFeed("session-1", FEED_PAGE);

    if (first?.status !== "failed" || second?.status !== "failed") {
      throw new Error("failed feed response was expected");
    }

    expect(first.generatedAt).toBe(feed.createdAt.toISOString());
    expect(second.generatedAt).toBe(feed.createdAt.toISOString());
    expect(second.generatedAt).toBe(first.generatedAt);
  });

  it("all sources failing persists generatedAt and returns it in the failed response", async () => {
    const { service, feed, entityManager } = createFailedCollectionService();

    await (service as unknown as { runCollection(feedId: string): Promise<void> }).runCollection(feed.id);
    const response = await service.getFeed("session-1", FEED_PAGE);

    expect(feed.generatedAt).toBeInstanceOf(Date);
    expect(entityManager.flush).toHaveBeenCalled();
    expect(response).toMatchObject({
      status: "failed",
      generatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      error: { code: "COLLECTION_FAILED", message: "채용 공고를 가져오지 못했습니다." },
    });
  });

  it("cached resident summary omits retrieval projection", async () => {
    const { service, feed } = createFailedCollectionService({ residentCount: 20 });

    await (service as unknown as { runCollection(feedId: string): Promise<void> }).runCollection(feed.id);

    expect(feed.sourceSummary).toEqual([
      expect.objectContaining({ sourceId: "cache", status: "succeeded" }),
    ]);
    expect((feed.sourceSummary as Array<Record<string, unknown>>)[0]).not.toHaveProperty("retrievalProjection");
  });

  it("collection exception persists generatedAt and returns no raw provider error", async () => {
    const providerError = new Error("provider secret detail");
    const { service, feed, entityManager } = createFailedCollectionService({ parseError: providerError });

    await (service as unknown as { runCollection(feedId: string): Promise<void> }).runCollection(feed.id);
    const response = await service.getFeed("session-1", FEED_PAGE);

    expect(feed.generatedAt).toBeInstanceOf(Date);
    expect(entityManager.flush).toHaveBeenCalled();
    expect(response).toMatchObject({
      status: "failed",
      generatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      error: { code: "COLLECTION_FAILED", message: "채용 공고를 가져오지 못했습니다." },
    });
    expect(JSON.stringify(response)).not.toContain(providerError.message);
  });
});
