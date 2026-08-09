import { FeedService } from "../feed.service";

function createReadyFeed() {
  return {
    id: "feed-1",
    status: "ready",
    criteria: { version: 1 },
    generatedAt: new Date("2026-08-09T00:00:00.000Z"),
    totalCount: 3,
    sourceSummary: [],
  };
}

function createItem(id: string, rank: number, postingId: string, dedupeKey: string) {
  return {
    id,
    rank,
    score: 90 - rank,
    reasons: [{ kind: "match", text: "직무가 일치합니다." }],
    posting: { id: postingId, dedupeKey, sourceId: "work24" },
  };
}

describe("FeedService.getFeed preferences", () => {
  const feedRepo = { findOne: jest.fn() };
  const itemRepo = { find: jest.fn(), getEntityManager: jest.fn() };
  const sessionRepo = {};
  const jobsService = {
    findByDedupeKeys: jest.fn(),
    toDto: jest.fn((posting: { readonly id: string }) => ({ id: posting.id })),
  };
  const ingestionService = {};
  const contracts = {};
  const jobMcp = {};
  const preferenceRepo = { find: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    feedRepo.findOne.mockResolvedValue(createReadyFeed());
    itemRepo.find.mockResolvedValue([
      createItem("item-1", 1, "job-1", "dedupe-1"),
      createItem("item-2", 2, "job-2", "dedupe-2"),
      createItem("item-3", 3, "job-3", "dedupe-3"),
    ]);
    jobsService.findByDedupeKeys.mockResolvedValue([]);
    preferenceRepo.find.mockResolvedValue([
      { userId: "user-1", preference: "excluded", job: { id: "job-2" } },
      { userId: "user-1", preference: "saved", job: { id: "job-3" } },
    ]);
  });

  it("hides excluded postings and exposes each logged-in user's preference", async () => {
    const service = new FeedService(
      feedRepo as never,
      itemRepo as never,
      preferenceRepo as never,
      sessionRepo as never,
      jobsService as never,
      ingestionService as never,
      contracts as never,
      jobMcp as never,
      {} as never,
    );

    const response = await service.getFeed(
      "session-1",
      { cursor: null, limit: 20, sort: "score", minScore: 0, preference: "all" },
      "user-1",
    );

    expect(response).toMatchObject({
      status: "ready",
      totalCount: 2,
      items: [
        { id: "item-1", preference: "none" },
        { id: "item-3", preference: "saved" },
      ],
    });
  });

  it("returns only saved postings when requested", async () => {
    const service = new FeedService(
      feedRepo as never,
      itemRepo as never,
      preferenceRepo as never,
      sessionRepo as never,
      jobsService as never,
      ingestionService as never,
      contracts as never,
      jobMcp as never,
      {} as never,
    );

    const response = await service.getFeed(
      "session-1",
      { cursor: null, limit: 20, sort: "score", minScore: 0, preference: "saved" },
      "user-1",
    );

    expect(response).toMatchObject({
      status: "ready",
      totalCount: 1,
      items: [{ id: "item-3", preference: "saved" }],
    });
  });
});
