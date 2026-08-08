import { UserAuthService } from "../user-auth.service";

const forkedRepository = { findOne: jest.fn() };
const forkedEntityManager = {
  getRepository: () => forkedRepository,
  persistAndFlush: jest.fn(),
};
const entityManager = { fork: jest.fn(() => forkedEntityManager) };
const repository = {
  getEntityManager: () => entityManager,
};

const config = {
  get: jest.fn((key: string) => {
    const values: Record<string, string | number> = {
      USER_SESSION_SECRET: "test-user-session-secret-that-is-at-least-32-characters",
      USER_SESSION_TTL_SECONDS: 2_592_000,
    };
    return values[key];
  }),
};

describe("UserAuthService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forkedRepository.findOne.mockResolvedValue(null);
  });

  it("registers a new user and issues a session token", async () => {
    const service = new UserAuthService(repository as never, config as never);

    const result = await service.register("user@example.com", "password123", "홍길동");

    expect(result.accessToken.split(".")).toHaveLength(3);
    expect(result.user.email).toBe("user@example.com");
    expect(result.user.displayName).toBe("홍길동");
    expect(forkedEntityManager.persistAndFlush).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "user@example.com",
        passwordHash: expect.stringMatching(/^scrypt\$/),
      }),
    );
  });

  it("rejects registration with duplicate email", async () => {
    const service = new UserAuthService(repository as never, config as never);
    await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    await expect(service.register("user@example.com", "password456", "김철수")).rejects.toThrow(
      "이미 등록된 이메일",
    );
  });

  it("logs in with correct credentials", async () => {
    const service = new UserAuthService(repository as never, config as never);
    await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    const result = await service.login("user@example.com", "password123");

    expect(result.accessToken.split(".")).toHaveLength(3);
    expect(result.user.email).toBe("user@example.com");
  });

  it("rejects login with wrong password", async () => {
    const service = new UserAuthService(repository as never, config as never);
    await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    await expect(service.login("user@example.com", "wrong-password")).rejects.toThrow(
      "이메일 또는 비밀번호가 올바르지 않습니다",
    );
  });

  it("authenticates with valid bearer token", async () => {
    const service = new UserAuthService(repository as never, config as never);
    const loginResult = await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    const identity = await service.authenticate(`Bearer ${loginResult.accessToken}`);

    expect(identity.email).toBe("user@example.com");
    expect(identity.displayName).toBe("홍길동");
  });

  it("rejects authentication without token", async () => {
    const service = new UserAuthService(repository as never, config as never);

    await expect(service.authenticate(undefined)).rejects.toThrow("인증 토큰이 필요합니다");
  });

  it("returns null when optional authentication has no bearer token", async () => {
    const service = new UserAuthService(repository as never, config as never);

    await expect(service.authenticateOptional(undefined)).resolves.toBeNull();
  });

  it("rejects authentication with invalid token", async () => {
    const service = new UserAuthService(repository as never, config as never);

    await expect(service.authenticate("Bearer invalid.token.value")).rejects.toThrow(
      "인증 토큰이 올바르지 않습니다",
    );
  });
});
