import { NotFoundException } from "@nestjs/common";
import { UniqueConstraintViolationException } from "@mikro-orm/core";
import { UserJobApplicationService } from "../user-job-application.service";

describe("UserJobApplicationService", () => {
  const entityManager = {
    findOne: jest.fn(),
    persist: jest.fn(),
    flush: jest.fn(),
    transactional: jest.fn(),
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
    entityManager.transactional.mockImplementation(async (callback: (transaction: typeof entityManager) => Promise<unknown>) => callback(entityManager));
    applicationRepo.findOne.mockResolvedValue(null);
    entityManager.findOne.mockImplementation(async () => applicationRepo.findOne());
    applicationRepo.find.mockResolvedValue([]);
    jobsService.getEntityOrThrow.mockResolvedValue({
      id: "job-1",
      title: "Backend Engineer",
      companyName: "JobCodi",
      url: "https://example.com/jobs/1",
      closesAt: null,
      isRolling: true,
    });
    preferences.setPreference.mockResolvedValue({ jobId: "job-1", preference: "saved" });
  });

  it("adds a job once and guarantees it is saved", async () => {
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    const result = await service.addToBoard("user-1", "job-1");

    expect(result).toEqual({
      id: expect.any(String),
      status: "reviewing",
      plannedAt: null,
      appliedAt: null,
      note: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true },
    });
    expect(preferences.setPreference).toHaveBeenCalledWith("user-1", "job-1", "saved", entityManager);
    expect(entityManager.persist).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-1",
      job: expect.objectContaining({ id: "job-1" }),
    }));
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("returns the existing board item without creating a duplicate", async () => {
    const createdAt = new Date("2026-08-01T01:02:03.000Z");
    const updatedAt = new Date("2026-08-02T04:05:06.000Z");
    const existing = {
      id: "application-1",
      userId: "user-1",
      status: "planned",
      plannedAt: null,
      appliedAt: null,
      note: null,
      createdAt,
      updatedAt,
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true, contentHash: "secret" },
    };
    applicationRepo.findOne.mockResolvedValue(existing);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.addToBoard("user-1", "job-1")).resolves.toEqual({
      id: "application-1",
      status: "planned",
      plannedAt: null,
      appliedAt: null,
      note: null,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true },
    });

    expect(entityManager.persist).not.toHaveBeenCalled();
    expect(entityManager.flush).not.toHaveBeenCalled();
  });

  it("returns the same application for sequential retries of the same job", async () => {
    let persisted: object | null = null;
    entityManager.findOne
      .mockResolvedValueOnce(null)
      .mockImplementation(async () => persisted);
    entityManager.persist.mockImplementation((entity: object) => {
      persisted = entity;
    });
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    const first = await service.addToBoard("user-1", "job-1");
    const second = await service.addToBoard("user-1", "job-1");

    expect(second.id).toBe(first.id);
    expect(entityManager.persist).toHaveBeenCalledTimes(1);
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
    expect(preferences.setPreference).toHaveBeenCalledTimes(2);
  });

  it("returns the existing application when a concurrent insert loses the unique race", async () => {
    const createdAt = new Date("2026-08-01T01:02:03.000Z");
    const updatedAt = new Date("2026-08-02T04:05:06.000Z");
    const existing = {
      id: "application-winner",
      userId: "user-1",
      status: "reviewing",
      plannedAt: null,
      appliedAt: null,
      note: null,
      createdAt,
      updatedAt,
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true },
    };
    const postgresError = Object.assign(new Error("duplicate key value violates unique constraint"), {
      code: "23505",
      constraint: "user_job_application_user_id_job_id_unique",
    });
    entityManager.transactional.mockRejectedValueOnce(new UniqueConstraintViolationException(postgresError));
    applicationRepo.findOne.mockResolvedValueOnce(existing);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.addToBoard("user-1", "job-1")).resolves.toEqual(expect.objectContaining({
      id: "application-winner",
      status: "reviewing",
      job: expect.objectContaining({ id: "job-1" }),
    }));

    expect(applicationRepo.findOne).toHaveBeenCalledWith(
      { userId: "user-1", job: "job-1" },
      { populate: ["job"] },
    );
  });

  it("does not swallow ordinary persistence failures", async () => {
    const persistenceError = new Error("database unavailable");
    entityManager.transactional.mockRejectedValueOnce(persistenceError);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.addToBoard("user-1", "job-1")).rejects.toBe(persistenceError);

    expect(applicationRepo.findOne).not.toHaveBeenCalled();
  });

  it("rolls back preference and application writes at one transaction boundary", async () => {
    preferences.setPreference.mockRejectedValueOnce(new Error("preference write failed"));
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.addToBoard("user-1", "job-1")).rejects.toThrow("preference write failed");

    expect(entityManager.transactional).toHaveBeenCalledTimes(1);
    expect(entityManager.persist).not.toHaveBeenCalled();
    expect(entityManager.flush).not.toHaveBeenCalled();
  });

  it("maps application lists without ORM or internal job fields", async () => {
    const createdAt = new Date("2026-08-03T01:02:03.000Z");
    const updatedAt = new Date("2026-08-04T04:05:06.000Z");
    applicationRepo.find.mockResolvedValue([{
      id: "application-1",
      userId: "user-1",
      status: "planned",
      plannedAt: null,
      appliedAt: null,
      note: "prepare portfolio",
      createdAt,
      updatedAt,
      job: {
        id: "job-1",
        title: "Backend Engineer",
        companyName: "JobCodi",
        url: "https://example.com/jobs/1",
        closesAt: null,
        isRolling: true,
        contentHash: "internal",
        sourceKey: "internal-source-key",
      },
    }]);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.listForUser("user-1")).resolves.toEqual([{
      id: "application-1",
      status: "planned",
      plannedAt: null,
      appliedAt: null,
      note: "prepare portfolio",
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true },
    }]);
  });

  it("sets appliedAt when transitioning to applied without an explicit date", async () => {
    const application = { id: "application-1", userId: "user-1", status: "reviewing", plannedAt: null, appliedAt: null, note: null, createdAt: new Date(), updatedAt: new Date(), job: { id: "job-1", title: "A", companyName: "C", url: "https://example.com/1", closesAt: null, isRolling: true } };
    applicationRepo.findOne.mockResolvedValue(application);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    const result = await service.update("user-1", "application-1", { status: "applied" });

    expect(result.status).toBe("applied");
    expect(result.appliedAt).toEqual(expect.any(String));
    expect(entityManager.flush).toHaveBeenCalledTimes(1);
  });

  it("keeps appliedAt when moving an applied item to a different status", async () => {
    const appliedAt = new Date("2026-08-01T00:00:00.000Z");
    const application = { id: "application-1", userId: "user-1", status: "applied", plannedAt: null, appliedAt, note: null, createdAt: new Date(), updatedAt: new Date(), job: { id: "job-1", title: "A", companyName: "C", url: "https://example.com/1", closesAt: null, isRolling: true } };
    applicationRepo.findOne.mockResolvedValue(application);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await service.update("user-1", "application-1", { status: "planned" });

    expect(application.appliedAt).toBe(appliedAt);
  });

  it("maps updated applications without ORM or internal job fields", async () => {
    const createdAt = new Date("2026-08-05T01:02:03.000Z");
    const updatedAt = new Date("2026-08-06T04:05:06.000Z");
    const application = {
      id: "application-1",
      userId: "user-1",
      status: "reviewing",
      plannedAt: null,
      appliedAt: null,
      note: null,
      createdAt,
      updatedAt,
      job: {
        id: "job-1",
        title: "Backend Engineer",
        companyName: "JobCodi",
        url: "https://example.com/jobs/1",
        closesAt: null,
        isRolling: true,
        contentHash: "internal",
      },
    };
    applicationRepo.findOne.mockResolvedValue(application);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.update("user-1", "application-1", { note: "ready" })).resolves.toEqual({
      id: "application-1",
      status: "reviewing",
      plannedAt: null,
      appliedAt: null,
      note: "ready",
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
      job: { id: "job-1", title: "Backend Engineer", companyName: "JobCodi", url: "https://example.com/jobs/1", closesAt: null, isRolling: true },
    });
  });

  it("returns only active applications closing within three days in deadline order", async () => {
    const now = new Date("2026-08-09T00:00:00.000Z");
    const reminders = [
      { id: "application-urgent", userId: "user-1", status: "planned", note: "private", job: { id: "job-1", title: "A", companyName: "C", url: "https://example.com/1", closesAt: new Date("2026-08-09T12:00:00.000Z"), isRolling: false, contentHash: "internal" } },
      { id: "application-soon", userId: "user-1", status: "reviewing", note: "private", job: { id: "job-2", title: "B", companyName: "D", url: "https://example.com/2", closesAt: new Date("2026-08-11T00:00:00.000Z"), isRolling: false, contentHash: "internal" } },
    ];
    applicationRepo.find.mockResolvedValue(reminders);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.listDeadlineReminders("user-1", now)).resolves.toEqual([
      { id: "application-urgent", status: "planned", closesAt: "2026-08-09T12:00:00.000Z", job: { id: "job-1", title: "A", companyName: "C", url: "https://example.com/1", closesAt: "2026-08-09T12:00:00.000Z", isRolling: false } },
      { id: "application-soon", status: "reviewing", closesAt: "2026-08-11T00:00:00.000Z", job: { id: "job-2", title: "B", companyName: "D", url: "https://example.com/2", closesAt: "2026-08-11T00:00:00.000Z", isRolling: false } },
    ]);

    expect(applicationRepo.find).toHaveBeenCalledWith(
      {
        userId: "user-1",
        status: { $in: ["reviewing", "planned"] },
        job: { closesAt: { $gt: now, $lte: new Date("2026-08-12T00:00:00.000Z") } },
      },
      { populate: ["job"], orderBy: { job: { closesAt: "asc" }, createdAt: "desc" } },
    );
  });

  it("does not reveal another user's application", async () => {
    applicationRepo.findOne.mockResolvedValue(null);
    const service = new UserJobApplicationService(applicationRepo as never, jobsService as never, preferences as never);

    await expect(service.update("user-1", "application-2", { note: "hello" })).rejects.toBeInstanceOf(NotFoundException);
  });
});
