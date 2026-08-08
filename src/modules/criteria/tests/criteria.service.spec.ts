import { SessionStateInvalidException } from "../../../common/exceptions/domain.exception";
import { CriteriaService } from "../criteria.service";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";
import { SearchCriteriaVersion } from "../entities/search-criteria-version.entity";

function makeRepo(existing: SearchCriteriaVersion | null, lockedSession: DiscoverySession | null = null) {
  const feedRepo = { findOne: jest.fn().mockResolvedValue(null) };
  const em = {
    persist: jest.fn(),
    flush: jest.fn().mockResolvedValue(undefined),
    findOne: jest.fn().mockImplementation((entity: unknown) => (entity === DiscoverySession ? lockedSession : existing)),
    getRepository: jest.fn().mockReturnValue(feedRepo),
    transactional: jest.fn(async (callback: (transactionalEm: unknown) => unknown): Promise<unknown> => callback(em)),
  };
  return { getEntityManager: () => em, findOne: jest.fn().mockResolvedValue(existing), em, feedRepo };
}

function makeContracts() {
  return {
    searchCriteriaSchema: { parse: (value: unknown) => value },
    criteriaPatchSchema: { safeParse: (value: unknown) => ({ success: true as const, data: value }) },
    mergeCriteriaPatch: (base: Record<string, unknown>, patch: Record<string, unknown>) => ({ ...base, ...patch }),
    queryFromCriteria: (criteria: unknown) => criteria,
  };
}

function makeSession(status: string): DiscoverySession {
  const session = new DiscoverySession(new Date(Date.now() + 60_000));
  session.status = status;
  return session;
}

describe("CriteriaService.confirm", () => {
  it("rejects confirming a session that is not criteria_ready (409)", async () => {
    const session = makeSession("interviewing");
    const version = Object.assign(new SearchCriteriaVersion(), { version: 1, payload: {}, sources: {} });
    const repo = makeRepo(version, session);
    const jobsService = { count: jest.fn() };
    const feedService = { beginCollection: jest.fn() };
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, jobsService as never, feedService as never, { activateSession: jest.fn() } as never);

    await expect(service.confirm(session)).rejects.toBeInstanceOf(SessionStateInvalidException);
    expect(feedService.beginCollection).not.toHaveBeenCalled();
  });

  it("reschedules the active feed when confirmation is retried after collection starts", async () => {
    const session = makeSession("collecting");
    const repo = makeRepo(null, session);
    const existingFeed = { id: "feed-existing", criteria: { version: 1 } };
    repo.feedRepo.findOne.mockResolvedValue(existingFeed);
    const feedService = { startCollection: jest.fn() };
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, {} as never, feedService as never, { activateSession: jest.fn() } as never);

    const result = await service.confirm(session);

    expect(result).toEqual({ feedId: "feed-existing", criteriaVersion: 1 });
    expect(feedService.startCollection).toHaveBeenCalledWith("feed-existing");
  });

  it("transitions criteria_ready→collecting, creates the feed in the lock transaction, then starts collection", async () => {
    const session = makeSession("criteria_ready");
    const version = Object.assign(new SearchCriteriaVersion(), { version: 1, payload: {}, sources: {}, confirmedAt: null });
    const repo = makeRepo(version, session);
    const jobsService = { count: jest.fn() };
    const feedService = { startCollection: jest.fn() };
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, jobsService as never, feedService as never, { activateSession: jest.fn() } as never);

    const result = await service.confirm(session);

    expect(session.status).toBe("collecting");
    expect(version.confirmedAt).not.toBeNull();
    expect(repo.em.transactional).toHaveBeenCalledTimes(1);
    expect(repo.em.persist).toHaveBeenCalledTimes(1);
    expect(feedService.startCollection).toHaveBeenCalledWith(result.feedId);
    expect(result.criteriaVersion).toBe(1);
  });

  it("activates the authenticated user's profile once criteria confirmation succeeds", async () => {
    const session = makeSession("criteria_ready");
    session.ownerUserId = "user-1";
    const version = Object.assign(new SearchCriteriaVersion(), { version: 1, payload: {}, sources: {}, confirmedAt: null });
    const repo = makeRepo(version, session);
    const feedService = { startCollection: jest.fn() };
    const profiles = { activateSession: jest.fn().mockResolvedValue(undefined) };
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, {} as never, feedService as never, profiles as never);

    await service.confirm(session);

    expect(profiles.activateSession).toHaveBeenCalledWith(session);
  });
});

describe("CriteriaService.patch", () => {
  it("rejects edits after collection has started", async () => {
    const base = Object.assign(new SearchCriteriaVersion(), { version: 1, payload: {}, sources: {} });
    const repo = makeRepo(base);
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, {} as never, {} as never, {} as never);

    await expect(service.patch(makeSession("collecting"), { regions: ["BUSAN"] })).rejects.toBeInstanceOf(SessionStateInvalidException);
    expect(repo.getEntityManager().persist).not.toHaveBeenCalled();
  });

  it("creates a new version (array replace, not merge) and marks touched fields as manual origin", async () => {
    const base = Object.assign(new SearchCriteriaVersion(), {
      version: 1,
      payload: { regions: ["SEOUL"], excludeKeywords: [] },
      sources: { regions: { origin: "form" } },
    });
    const repo = makeRepo(base);
    const jobsService = { count: jest.fn().mockResolvedValue(42) };
    const feedService = { beginCollection: jest.fn() };
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, jobsService as never, feedService as never, { activateSession: jest.fn() } as never);

    const session = makeSession("criteria_ready");
    const { dto, estimatedCount } = await service.patch(session, { regions: ["BUSAN"] });

    expect(dto.version).toBe(2);
    expect(dto.payload).toEqual({ regions: ["BUSAN"], excludeKeywords: [] });
    expect(dto.sources["regions"]).toEqual({ origin: "manual" });
    expect(estimatedCount).toBe(42);
  });

  it("throws when no criteria version exists yet for the session", async () => {
    const repo = makeRepo(null);
    const service = new CriteriaService(repo as never, makeContracts() as never, {} as never, {} as never, {} as never, {} as never);
    await expect(service.getLatestEntityOrThrow("no-such-session")).rejects.toBeInstanceOf(SessionStateInvalidException);
  });
});
