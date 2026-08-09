import { DailyFeedSummaryService } from "../daily-feed-summary.service";

describe("DailyFeedSummaryService", () => {
  const entityManager = { persistAndFlush: jest.fn() };
  const repository = { findOne: jest.fn(), getEntityManager: () => entityManager };

  beforeEach(() => {
    jest.clearAllMocks();
    repository.findOne.mockResolvedValue(null);
  });

  it("creates a user-scoped daily summary for a scheduler refresh", async () => {
    const service = new DailyFeedSummaryService(repository as never);
    const generatedAt = new Date("2026-08-10T01:00:00.000Z");

    await service.upsert({ userId: "user-1", sessionId: "session-1", refreshDate: "2026-08-10", newCount: 2, closingSoonCount: 1, removedCount: 3, generatedAt });

    expect(entityManager.persistAndFlush).toHaveBeenCalledWith(expect.objectContaining({ userId: "user-1", sessionId: "session-1", refreshDate: "2026-08-10", newCount: 2, closingSoonCount: 1, removedCount: 3 }));
  });
});
