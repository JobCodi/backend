import { SessionsController } from "../sessions.controller";

describe("SessionsController", () => {
  it("delegates session reads to the shared session access policy", async () => {
    const sessionsService = { getSessionDto: jest.fn().mockResolvedValue({ sessionId: "session-1" }) };
    const sessionAccessService = { getSessionOrThrow: jest.fn().mockResolvedValue({ id: "session-1" }) };
    const controller = new SessionsController(sessionsService as never, {} as never, sessionAccessService as never);

    await expect(controller.getSession("session-1", "Bearer owner-token")).resolves.toEqual({ sessionId: "session-1" });
    expect(sessionAccessService.getSessionOrThrow).toHaveBeenCalledWith("session-1", "Bearer owner-token");
  });
});
