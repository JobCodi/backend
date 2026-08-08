import { ProfileRefreshSchedulerService } from "../profile-refresh-scheduler.service";

describe("ProfileRefreshSchedulerService.runDailyRefresh", () => {
  it("rebuilds each active profile feed once at the scheduled refresh", async () => {
    const profiles = {
      find: jest.fn().mockResolvedValue([
        { session: { id: "session-1", status: "ready" } },
        { session: { id: "session-2", status: "ready" } },
      ]),
    };
    const feedService = { refreshForSchedule: jest.fn().mockResolvedValue(undefined) };
    const service = new ProfileRefreshSchedulerService(profiles as never, feedService as never);

    await service.runDailyRefresh();

    expect(feedService.refreshForSchedule).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: "session-1" }));
    expect(feedService.refreshForSchedule).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: "session-2" }));
  });
});
