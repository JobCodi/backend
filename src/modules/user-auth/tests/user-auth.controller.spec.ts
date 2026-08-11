import { UserAuthController } from "../user-auth.controller";

describe("UserAuthController", () => {
  const user = { id: "user-1", email: "user@example.com", displayName: "홍길동" };
  const session = {
    accessToken: "access-token",
    refreshToken: "refresh-token",
    expiresAt: "2026-08-11T00:15:00.000Z",
    refreshExpiresAt: "2026-09-10T00:00:00.000Z",
    user,
  };
  const userAuthService = {
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    authenticate: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    userAuthService.refresh.mockResolvedValue(session);
    userAuthService.logout.mockResolvedValue(undefined);
  });

  it("accepts the refresh credential only in the backend request body and returns a rotated session", async () => {
    const controller = new UserAuthController(userAuthService as never);

    await expect(controller.refresh({ refreshToken: "refresh-token" })).resolves.toEqual(session);
    expect(userAuthService.refresh).toHaveBeenCalledWith("refresh-token");
  });

  it("returns no response body from logout after forwarding the backend-only refresh credential", async () => {
    const controller = new UserAuthController(userAuthService as never);

    await expect(controller.logout({ refreshToken: "refresh-token" })).resolves.toBeUndefined();
    expect(userAuthService.logout).toHaveBeenCalledWith("refresh-token");
  });

  it("rejects a missing refresh credential before invoking the service", async () => {
    const controller = new UserAuthController(userAuthService as never);

    await expect(controller.refresh({})).rejects.toMatchObject({ status: 400 });
    expect(userAuthService.refresh).not.toHaveBeenCalled();
  });

  it("forwards empty and oversized string credentials to the service for canonical token handling", async () => {
    const controller = new UserAuthController(userAuthService as never);

    await expect(controller.refresh({ refreshToken: "" })).resolves.toEqual(session);
    await expect(controller.refresh({ refreshToken: "x".repeat(8_193) })).resolves.toEqual(session);
    expect(userAuthService.refresh).toHaveBeenNthCalledWith(1, "");
    expect(userAuthService.refresh).toHaveBeenNthCalledWith(2, "x".repeat(8_193));
  });
});
