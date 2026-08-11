import { DiscoveryController } from "../discovery.controller";

describe("DiscoveryController", () => {
  it("applies the shared session access policy before submitting a turn", async () => {
    const discoveryService = { submitAnswer: jest.fn().mockResolvedValue({ status: "criteria_ready", criteria: {}, estimatedCount: 0 }) };
    const sessionAccessService = { getSessionOrThrow: jest.fn().mockResolvedValue({ id: "session-1" }) };
    const controller = new DiscoveryController(discoveryService as never, sessionAccessService as never);

    await controller.submitTurn("session-1", { turnIndex: 1, answer: "백엔드" }, "Bearer owner-token");
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenCalledWith("session-1", "Bearer owner-token");
  });
});
