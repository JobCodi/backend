import { FeedController } from "../feed.controller";

describe("FeedController", () => {
  it("applies the shared session access policy to every feed route", async () => {
    const session = { id: "session-1" };
    const feedService = {
      getFeed: jest.fn().mockResolvedValue({ status: "ready", items: [] }),
      getFeedItem: jest.fn().mockResolvedValue({ id: "item-1" }),
      refresh: jest.fn().mockResolvedValue({ ok: true }),
    };
    const contracts = { pageRequestSchema: { safeParse: (value: unknown) => ({ success: true as const, data: value }) } };
    const sessionAccessService = { getSessionOrThrow: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticateOptional: jest.fn().mockResolvedValue(null) };
    const controller = new FeedController(feedService as never, contracts as never, userAuthService as never, sessionAccessService as never);

    await controller.getFeed("session-1", {}, "Bearer owner-token");
    await controller.getFeedItem("session-1", "item-1", "Bearer owner-token");
    await controller.refresh("session-1", "Bearer owner-token");

    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(1, "session-1", "Bearer owner-token");
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(2, "session-1", "Bearer owner-token");
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(3, "session-1", "Bearer owner-token");
  });
});
