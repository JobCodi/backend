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
    const service = new ProfileService(profileRepo as never, {} as never, {} as never, {} as never, {} as never);

    await service.activateSession(makeSession("session-new", "user-1"));

    expect(profile.session.id).toBe("session-new");
    expect(entityManager.persistAndFlush).toHaveBeenCalledWith(profile);
  });

  it("does not create an active profile for an anonymous session", async () => {
    const profileRepo = {
      findOne: jest.fn(),
      getEntityManager: () => ({ persistAndFlush: jest.fn() }),
    };
    const service = new ProfileService(profileRepo as never, {} as never, {} as never, {} as never, {} as never);

    await service.activateSession(makeSession("anonymous-session", null));

    expect(profileRepo.findOne).not.toHaveBeenCalled();
    expect(profileRepo.getEntityManager().persistAndFlush).not.toHaveBeenCalled();
  });

  it("compares the newest two versions only for the authenticated active profile", async () => {
    const profileRepo = {
      findOne: jest.fn().mockResolvedValue({ session: makeSession("session-1", "user-1") }),
      getEntityManager: () => ({ persistAndFlush: jest.fn() }),
    };
    const criteriaRepo = {
      find: jest.fn().mockResolvedValue([
        { version: 3, payload: { role: "frontend" } },
        { version: 2, payload: { role: "backend" } },
      ]),
    };
    const jobs = { count: jest.fn().mockResolvedValueOnce(18).mockResolvedValueOnce(12) };
    const contracts = {
      searchCriteriaSchema: { parse: jest.fn((payload: unknown) => payload) },
      queryFromCriteria: jest.fn((payload: unknown) => payload),
    };
    const service = new ProfileService(profileRepo as never, {} as never, criteriaRepo as never, jobs as never, contracts as never);

    await expect(service.getCriteriaComparison("user-1")).resolves.toEqual({
      current: { version: 3, estimatedCount: 18, payload: { role: "frontend" } },
      previous: { version: 2, estimatedCount: 12, payload: { role: "backend" } },
    });
    expect(criteriaRepo.find).toHaveBeenCalledWith({ session: "session-1" }, { orderBy: { version: "desc" }, limit: 2 });
  });
});
