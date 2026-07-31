import { ValidationFailedException, SessionNotFoundException } from "../../../common/exceptions/domain.exception";
import { SessionsService } from "../sessions.service";
import { DiscoverySession } from "../entities/discovery-session.entity";

function makeRepo() {
  const em = { persist: jest.fn(), flush: jest.fn().mockResolvedValue(undefined) };
  return { getEntityManager: () => em, findOne: jest.fn(), find: jest.fn() };
}

function makeContracts(valid = true) {
  return {
    goalInputSchema: {
      safeParse: (value: unknown) =>
        valid
          ? { success: true as const, data: value }
          : { success: false as const, error: { issues: [{ path: ["jobFamily"], message: "required" }] } },
    },
  };
}

describe("SessionsService", () => {
  it("creates a session and delegates the first turn to DiscoveryService", async () => {
    const sessionRepo = makeRepo();
    const turnRepo = makeRepo();
    const discoveryService = {
      startFirstTurn: jest.fn().mockResolvedValue({
        turn: { index: 1, slot: "role_detail", question: "?", choices: [], allowsFreeText: true },
        remainingTurns: 4,
        fallback: true,
      }),
    };

    const service = new SessionsService(
      sessionRepo as never,
      turnRepo as never,
      makeContracts(true) as never,
      discoveryService as never,
    );

    const result = await service.createSession({ jobFamily: "DEV", companySizes: ["MID"], experienceLevel: "ENTRY" });

    expect(result.status).toBe("interviewing");
    expect(result.remainingTurns).toBe(4);
    expect(result.fallback).toBe(true);
    expect(discoveryService.startFirstTurn).toHaveBeenCalledTimes(1);
    expect(sessionRepo.getEntityManager().persist).toHaveBeenCalled();
    expect(sessionRepo.getEntityManager().flush).toHaveBeenCalled();
  });

  it("rejects an invalid goalInput with VALIDATION_FAILED (400) before touching the DB", async () => {
    const sessionRepo = makeRepo();
    const turnRepo = makeRepo();
    const discoveryService = { startFirstTurn: jest.fn() };

    const service = new SessionsService(
      sessionRepo as never,
      turnRepo as never,
      makeContracts(false) as never,
      discoveryService as never,
    );

    await expect(service.createSession({})).rejects.toBeInstanceOf(ValidationFailedException);
    expect(discoveryService.startFirstTurn).not.toHaveBeenCalled();
    expect(sessionRepo.getEntityManager().persist).not.toHaveBeenCalled();
  });

  it("throws SessionNotFoundException (404) for an unknown session id", async () => {
    const sessionRepo = makeRepo();
    sessionRepo.findOne.mockResolvedValue(null);
    const turnRepo = makeRepo();

    const service = new SessionsService(sessionRepo as never, turnRepo as never, makeContracts() as never, {} as never);

    await expect(service.getSessionOrThrow("missing-id")).rejects.toBeInstanceOf(SessionNotFoundException);
  });

  it("treats an expired session as not found", async () => {
    const sessionRepo = makeRepo();
    const expired = new DiscoverySession(new Date(Date.now() - 1000));
    sessionRepo.findOne.mockResolvedValue(expired);
    const turnRepo = makeRepo();

    const service = new SessionsService(sessionRepo as never, turnRepo as never, makeContracts() as never, {} as never);

    await expect(service.getSessionOrThrow(expired.id)).rejects.toBeInstanceOf(SessionNotFoundException);
    expect(expired.status).toBe("abandoned");
  });
});
