import { UserJobPreferenceService } from "../user-job-preference.service";

describe("UserJobPreferenceService", () => {
  const entityManager = {
    persist: jest.fn(),
    remove: jest.fn(),
    flush: jest.fn(),
  };
  const preferenceRepo = {
    findOne: jest.fn(),
    getEntityManager: () => entityManager,
  };
  const jobsService = {
    getEntityOrThrow: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    preferenceRepo.findOne.mockResolvedValue(null);
    jobsService.getEntityOrThrow.mockResolvedValue({ id: "job-1" });
  });

  it("creates a saved preference scoped to the authenticated user", async () => {
    const service = new UserJobPreferenceService(preferenceRepo as never, jobsService as never);

    await expect(service.setPreference("user-1", "job-1", "saved")).resolves.toEqual({
      jobId: "job-1",
      preference: "saved",
    });

    expect(jobsService.getEntityOrThrow).toHaveBeenCalledWith("job-1");
    expect(entityManager.persist).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", preference: "saved", job: { id: "job-1" } }),
    );
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("deletes an existing preference when status is none", async () => {
    const existing = { userId: "user-1", preference: "excluded" };
    preferenceRepo.findOne.mockResolvedValue(existing);
    const service = new UserJobPreferenceService(preferenceRepo as never, jobsService as never);

    await expect(service.setPreference("user-1", "job-1", "none")).resolves.toEqual({
      jobId: "job-1",
      preference: "none",
    });

    expect(entityManager.remove).toHaveBeenCalledWith(existing);
    expect(entityManager.persist).not.toHaveBeenCalled();
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("uses the supplied transaction entity manager for a saved preference write", async () => {
    const transaction = {
      findOne: jest.fn().mockResolvedValue(null),
      persist: jest.fn(),
      flush: jest.fn(),
    };
    const service = new UserJobPreferenceService(preferenceRepo as never, jobsService as never);

    await service.setPreference("user-1", "job-1", "saved", transaction as never);

    expect(transaction.findOne).toHaveBeenCalledWith(expect.any(Function), { userId: "user-1", job: "job-1" });
    expect(transaction.persist).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", preference: "saved", job: { id: "job-1" } }),
    );
    expect(transaction.flush).toHaveBeenCalledTimes(1);
    expect(preferenceRepo.findOne).not.toHaveBeenCalled();
    expect(entityManager.persist).not.toHaveBeenCalled();
  });
});
