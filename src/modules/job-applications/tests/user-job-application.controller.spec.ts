import { UserJobApplicationController } from "../user-job-application.controller";

describe("UserJobApplicationController", () => {
  const applications = {
    listForUser: jest.fn(),
    listDeadlineReminders: jest.fn(),
    addToBoard: jest.fn(),
    update: jest.fn(),
  };
  const userAuth = { authenticate: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    userAuth.authenticate.mockResolvedValue({ id: "user-1" });
  });

  it("lists only the authenticated user's applications", async () => {
    applications.listForUser.mockResolvedValue([{ id: "application-1" }]);
    const controller = new UserJobApplicationController(applications as never, userAuth as never);

    await expect(controller.list("Bearer token")).resolves.toEqual([{ id: "application-1" }]);
    expect(applications.listForUser).toHaveBeenCalledWith("user-1");
  });

  it("lists deadline reminders only for the authenticated user", async () => {
    const reminders = [{ id: "application-urgent", status: "planned", job: { id: "job-1" } }];
    applications.listDeadlineReminders.mockResolvedValue(reminders);
    const controller = new UserJobApplicationController(applications as never, userAuth as never);

    await expect(controller.reminders("Bearer token")).resolves.toEqual({ reminders });
    expect(applications.listDeadlineReminders).toHaveBeenCalledWith("user-1");
  });

  it("adds a job to the authenticated user's board", async () => {
    applications.addToBoard.mockResolvedValue({ id: "application-1" });
    const controller = new UserJobApplicationController(applications as never, userAuth as never);

    await expect(controller.add("job-1", "Bearer token")).resolves.toEqual({ id: "application-1" });
    expect(applications.addToBoard).toHaveBeenCalledWith("user-1", "job-1");
  });

  it("rejects notes longer than 1000 characters before the service", async () => {
    const controller = new UserJobApplicationController(applications as never, userAuth as never);

    await expect(controller.update("application-1", { note: "a".repeat(1001) }, "Bearer token")).rejects.toMatchObject({ status: 400 });
    expect(applications.update).not.toHaveBeenCalled();
  });
});
