import { NotFoundException } from "@nestjs/common";
import { UserJobApplicationService } from "../user-job-application.service";

describe("UserJobApplicationService", () => {
  const entityManager = {
    persist: jest.fn(),
    flush: jest.fn(),
  };
  const applicationRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    getEntityManager: () => entityManager,
  };
  const jobsService = { getEntityOrThrow: jest.fn() };
  const preferences = { setPreference: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    applicationRepo.findOne.mockResolvedValue(null);
    applicationRepo.find.mockResolvedValue([]);
    jobsService.getEntityOrThrow.mockResolvedValue({ id: "job-1" });
    preferences.setPreference.mockResolvedValue({ jobId: "job-1", preference: "saved" });
  });

  it("adds a job once and guarantees it is saved", async () => {
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    const result = await service.addToBoard("user-1", "job-1");

    expect(result).toEqual(expect.objectContaining({ userId: "user-1", status: "reviewing", job: { id: "job-1" } }));
    expect(preferences.setPreference).toHaveBeenCalledWith("user-1", "job-1", "saved");
    expect(entityManager.persist).toHaveBeenCalledWith(expect.objectContaining({ userId: "user-1", job: { id: "job-1" } }));
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("returns the existing board item without creating a duplicate", async () => {
    const existing = { id: "application-1", userId: "user-1", status: "planned", job: { id: "job-1" } };
    applicationRepo.findOne.mockResolvedValue(existing);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.addToBoard("user-1", "job-1")).resolves.toBe(existing);

    expect(entityManager.persist).not.toHaveBeenCalled();
    expect(entityManager.flush).not.toHaveBeenCalled();
  });

  it("sets appliedAt when transitioning to applied without an explicit date", async () => {
    const application = { id: "application-1", userId: "user-1", status: "reviewing", appliedAt: null };
    applicationRepo.findOne.mockResolvedValue(application);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    const result = await service.update("user-1", "application-1", { status: "applied" });

    expect(result.status).toBe("applied");
    expect(result.appliedAt).toBeInstanceOf(Date);
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("keeps appliedAt when moving an applied item to a different status", async () => {
    const appliedAt = new Date("2026-08-01T00:00:00.000Z");
    const application = { id: "application-1", userId: "user-1", status: "applied", appliedAt };
    applicationRepo.findOne.mockResolvedValue(application);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await service.update("user-1", "application-1", { status: "planned" });

    expect(application.appliedAt).toBe(appliedAt);
  });

  it("does not reveal another user's application", async () => {
    applicationRepo.findOne.mockResolvedValue(null);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.update("user-1", "application-2", { note: "hello" })).rejects.toBeInstanceOf(NotFoundException);
  });
});
