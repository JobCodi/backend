import { ProfileService } from "../profile.service";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";

function makeSession(id: string, ownerUserId: string | null): DiscoverySession {
  const session = new DiscoverySession(new Date(Date.now() + 60_000));
  session.id = id;
  session.ownerUserId = ownerUserId;
  return session;
}

describe("ProfileService.activateSession", () => {
  it("keeps one active profile per user and replaces the active session after a new confirmation", async () => {
    const profile = { userId: "user-1", session: makeSession("session-old", "user-1"), updatedAt: new Date() };
    const entityManager = { persistAndFlush: jest.fn().mockResolvedValue(undefined) };
    const profileRepo = {
      findOne: jest.fn().mockResolvedValue(profile),
      getEntityManager: () => entityManager,
    };
    const service = new ProfileService(profileRepo as never, {} as never);

    await service.activateSession(makeSession("session-new", "user-1"));

    expect(profile.session.id).toBe("session-new");
    expect(entityManager.persistAndFlush).toHaveBeenCalledWith(profile);
  });

  it("does not create an active profile for an anonymous session", async () => {
    const profileRepo = {
      findOne: jest.fn(),
      getEntityManager: () => ({ persistAndFlush: jest.fn() }),
    };
    const service = new ProfileService(profileRepo as never, {} as never);

    await service.activateSession(makeSession("anonymous-session", null));

    expect(profileRepo.findOne).not.toHaveBeenCalled();
    expect(profileRepo.getEntityManager().persistAndFlush).not.toHaveBeenCalled();
  });
});
