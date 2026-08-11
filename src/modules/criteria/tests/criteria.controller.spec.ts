import { CriteriaController } from "../criteria.controller";

describe("CriteriaController", () => {
  it("applies the shared session access policy to every criteria route", async () => {
    const session = { id: "session-1" };
    const criteriaService = {
      getLatest: jest.fn().mockResolvedValue({ dto: {}, estimatedCount: 0 }),
      patch: jest.fn().mockResolvedValue({ dto: {}, estimatedCount: 0 }),
      confirm: jest.fn().mockResolvedValue({ feedId: "feed-1", criteriaVersion: 1 }),
    };
    const sessionAccessService = { getSessionOrThrow: jest.fn().mockResolvedValue(session) };
    const controller = new CriteriaController(criteriaService as never, sessionAccessService as never);

    await controller.getCriteria("session-1", "Bearer owner-token");
    await controller.patchCriteria("session-1", { regions: ["SEOUL"] }, "Bearer owner-token");
    await controller.confirmCriteria("session-1", "Bearer owner-token");

    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(1, "session-1", "Bearer owner-token");
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(2, "session-1", "Bearer owner-token");
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenNthCalledWith(3, "session-1", "Bearer owner-token");
  });
});
