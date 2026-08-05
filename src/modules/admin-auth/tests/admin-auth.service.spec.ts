import { AdminAuthService } from "../admin-auth.service";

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
      ADMIN_BOOTSTRAP_EMAIL: "admin@jobcodi.test",
      ADMIN_BOOTSTRAP_PASSWORD: "correct-horse-battery-staple",
      ADMIN_SESSION_SECRET: "test-session-secret-that-is-at-least-32-characters",
      ADMIN_SESSION_TTL_SECONDS: 3600,
    };
    return values[key];
  }),
};

describe("AdminAuthService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forkedRepository.findOne.mockResolvedValue(null);
  });

  it("bootstraps the configured administrator through a forked EntityManager", async () => {
    const service = new AdminAuthService(repository as never, config as never);

    await service.onModuleInit();

    expect(entityManager.fork).toHaveBeenCalledWith({ clear: true });
    expect(forkedRepository.findOne).toHaveBeenCalledWith({ email: "admin@jobcodi.test" });
    expect(forkedEntityManager.persistAndFlush).toHaveBeenCalledWith(expect.objectContaining({
      email: "admin@jobcodi.test",
      passwordHash: expect.stringMatching(/^scrypt\$/),
    }));
  });

  it("issues a verifiable expiring session only for the configured administrator password", async () => {
    const service = new AdminAuthService(repository as never, config as never);
    await service.onModuleInit();
    const savedAdmin: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedAdmin);

    const session = await service.login("ADMIN@JOBCODI.TEST", "correct-horse-battery-staple");

    expect(session.accessToken.split(".")).toHaveLength(3);
    await expect(service.authenticate(`Bearer ${session.accessToken}`)).resolves.toEqual({ email: "admin@jobcodi.test" });
    await expect(service.login("admin@jobcodi.test", "wrong-password")).rejects.toThrow("관리자 인증");
  });

  it("rejects a modified or missing bearer token", async () => {
    const service = new AdminAuthService(repository as never, config as never);

    await expect(service.authenticate(undefined)).rejects.toThrow("관리자 인증");
    await expect(service.authenticate("Bearer altered.token.value")).rejects.toThrow("관리자 인증");
  });
});
