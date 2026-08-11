import { UnauthorizedException } from "@nestjs/common";
import { SessionNotFoundException } from "../../../common/exceptions/domain.exception";
import { DiscoverySession } from "../entities/discovery-session.entity";
import { SessionAccessService } from "../session-access.service";

function makeOwnedSession(ownerUserId: string | null): DiscoverySession {
  const session = new DiscoverySession(new Date(Date.now() + 60_000));
  session.ownerUserId = ownerUserId;
  return session;
}

describe("SessionAccessService", () => {
  it("allows the owner of an owned session", async () => {
    const session = makeOwnedSession("owner-1");
    const sessionRepo = { findOne: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticate: jest.fn().mockResolvedValue({ id: "owner-1" }) };
    const service = new SessionAccessService(sessionRepo as never, userAuthService as never);

    await expect(service.getSessionOrThrow(session.id, "Bearer owner-token")).resolves.toBe(session);
  });

  it("returns SessionNotFoundException for an owned session without a bearer token", async () => {
    const session = makeOwnedSession("owner-1");
    const sessionRepo = { findOne: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticate: jest.fn().mockRejectedValue(new UnauthorizedException()) };
    const service = new SessionAccessService(sessionRepo as never, userAuthService as never);

    await expect(service.getSessionOrThrow(session.id, undefined)).rejects.toBeInstanceOf(SessionNotFoundException);
  });

  it("returns SessionNotFoundException for an owned session with an invalid bearer token", async () => {
    const session = makeOwnedSession("owner-1");
    const sessionRepo = { findOne: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticate: jest.fn().mockRejectedValue(new UnauthorizedException()) };
    const service = new SessionAccessService(sessionRepo as never, userAuthService as never);

    await expect(service.getSessionOrThrow(session.id, "Bearer invalid-token")).rejects.toBeInstanceOf(SessionNotFoundException);
  });

  it("returns SessionNotFoundException for an owned session requested by a different user", async () => {
    const session = makeOwnedSession("owner-1");
    const sessionRepo = { findOne: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticate: jest.fn().mockResolvedValue({ id: "other-user" }) };
    const service = new SessionAccessService(sessionRepo as never, userAuthService as never);

    await expect(service.getSessionOrThrow(session.id, "Bearer other-token")).rejects.toBeInstanceOf(SessionNotFoundException);
  });

  it("allows anonymous sessions without authentication", async () => {
    const session = makeOwnedSession(null);
    const sessionRepo = { findOne: jest.fn().mockResolvedValue(session) };
    const userAuthService = { authenticate: jest.fn() };
    const service = new SessionAccessService(sessionRepo as never, userAuthService as never);

    await expect(service.getSessionOrThrow(session.id, undefined)).resolves.toBe(session);
    expect(userAuthService.authenticate).not.toHaveBeenCalled();
  });
});
