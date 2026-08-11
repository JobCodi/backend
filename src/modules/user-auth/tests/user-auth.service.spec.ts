import { HttpStatus, UnauthorizedException } from "@nestjs/common";
import { DuplicateEmailException, DomainException } from "../../../common/exceptions/domain.exception";
import { GlobalExceptionFilter } from "../../../common/filters/http-exception.filter";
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

    const error = await service.register("user@example.com", "password456", "김철수").then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DomainException);
    if (!(error instanceof DomainException)) {
      throw new Error("중복 이메일 가입은 도메인 예외여야 합니다.");
    }
    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(error.code).toBe("CONFLICT");

    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const filter = new GlobalExceptionFilter();
    filter.catch(
      error,
      {
        switchToHttp: () => ({ getResponse: () => response }),
      } as never,
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      error: { code: "CONFLICT", message: "이미 등록된 이메일입니다.", details: [] },
    });
  });

  it("normalizes a PostgreSQL duplicate key violation during registration", async () => {
    const service = new UserAuthService(repository as never, config as never);
    forkedEntityManager.persistAndFlush.mockRejectedValueOnce({
      code: "23505",
      detail: "Key (email)=(user@example.com) already exists.",
    });

    const error = await service.register("user@example.com", "password123", "홍길동").then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DuplicateEmailException);
    if (!(error instanceof DuplicateEmailException)) {
      throw new Error("PostgreSQL 중복 키 오류는 중복 이메일 예외여야 합니다.");
    }
    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(error.code).toBe("CONFLICT");
  });

  it("rethrows an unknown persistence error unchanged during registration", async () => {
    const service = new UserAuthService(repository as never, config as never);
    const persistenceError = new Error("database connection lost");
    forkedEntityManager.persistAndFlush.mockRejectedValueOnce(persistenceError);

    await expect(service.register("user@example.com", "password123", "홍길동")).rejects.toBe(
      persistenceError,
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

    const error = await service.login("user@example.com", "wrong-password").then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    if (!(error instanceof UnauthorizedException)) {
      throw new Error("잘못된 로그인 자격 증명은 401이어야 합니다.");
    }
    expect(error.getStatus()).toBe(HttpStatus.UNAUTHORIZED);

    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    new GlobalExceptionFilter().catch(
      error,
      {
        switchToHttp: () => ({ getResponse: () => response }),
      } as never,
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
    expect(response.json).toHaveBeenCalledWith({
      error: { code: "UNAUTHORIZED", message: "이메일 또는 비밀번호가 올바르지 않습니다.", details: [] },
    });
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
