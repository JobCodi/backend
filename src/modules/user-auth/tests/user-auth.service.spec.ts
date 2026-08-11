import { createHmac } from "node:crypto";
import { HttpStatus, UnauthorizedException } from "@nestjs/common";
import { DuplicateEmailException, DomainException } from "../../../common/exceptions/domain.exception";
import { GlobalExceptionFilter } from "../../../common/filters/http-exception.filter";
import { UserRefreshToken } from "../entities/user-refresh-token.entity";
import { MAX_REFRESH_TOKEN_CHARACTER_LENGTH, UserAuthService } from "../user-auth.service";

const forkedRepository = { findOne: jest.fn() };
const forkedEntityManager = {
  getRepository: () => forkedRepository,
  persistAndFlush: jest.fn(),
  persist: jest.fn(),
  findOne: jest.fn(),
  nativeUpdate: jest.fn(),
  transactional: jest.fn(),
};
forkedEntityManager.transactional.mockImplementation(async (callback: (em: typeof forkedEntityManager) => Promise<unknown>) => callback(forkedEntityManager));
const entityManager = { fork: jest.fn(() => forkedEntityManager) };
const repository = {
  getEntityManager: () => entityManager,
};

let persistedRefreshRecord: UserRefreshToken | null = null;
let persistedRefreshRecords = new Map<string, UserRefreshToken>();

const config = {
  get: jest.fn((key: string) => {
    const values: Record<string, string | number> = {
      USER_SESSION_SECRET: "test-user-session-secret-that-is-at-least-32-characters",
      USER_SESSION_TTL_SECONDS: 2_592_000,
      USER_ACCESS_TOKEN_TTL_SECONDS: 900,
      USER_REFRESH_TOKEN_TTL_SECONDS: 2_592_000,
    };
    return values[key];
  }),
};

describe("UserAuthService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    persistedRefreshRecord = null;
    persistedRefreshRecords = new Map<string, UserRefreshToken>();
    forkedRepository.findOne.mockResolvedValue(null);
    forkedEntityManager.findOne.mockResolvedValue(null);
    forkedEntityManager.transactional.mockImplementation(async (callback: (em: typeof forkedEntityManager) => Promise<unknown>) => callback(forkedEntityManager));
    forkedEntityManager.persist.mockImplementation((record: unknown) => {
      const refreshRecord = record as { tokenHash?: string };
      if (refreshRecord.tokenHash !== undefined) {
        persistedRefreshRecord = record as UserRefreshToken;
        persistedRefreshRecords.set(refreshRecord.tokenHash, record as UserRefreshToken);
        forkedEntityManager.findOne.mockImplementation(async (_entity: unknown, where: { tokenHash: string }) =>
          persistedRefreshRecords.get(where.tokenHash) ?? null,
        );
      }
    });
    forkedEntityManager.nativeUpdate.mockImplementation(
      async (
        _entity: unknown,
        where: {
          readonly tokenHash?: string;
          readonly familyId?: string;
          readonly revokedAt?: null;
          readonly expiresAt?: { readonly $gt?: Date };
        },
        data: { readonly revokedAt?: Date; readonly replacedAt?: Date },
      ) => {
        const minimumExpiresAt = where.expiresAt?.$gt;
        if (where.revokedAt !== null || minimumExpiresAt === undefined) {
          return 0;
        }
        const matchingRecords = [...persistedRefreshRecords.values()].filter((record) =>
          (where.tokenHash === undefined || record.tokenHash === where.tokenHash) &&
          (where.familyId === undefined || record.familyId === where.familyId) &&
          record.revokedAt === null &&
          record.expiresAt.getTime() > minimumExpiresAt.getTime(),
        );
        for (const record of matchingRecords) {
          record.revokedAt = data.revokedAt ?? null;
          record.replacedAt = data.replacedAt ?? null;
        }
        return matchingRecords.length;
      },
    );
  });

  it("registers a new user and issues a session token", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);

    const result = (await service.register("user@example.com", "password123", "홍길동")) as unknown as {
      readonly accessToken: string;
      readonly refreshToken: string;
      readonly expiresAt: string;
      readonly refreshExpiresAt: string;
      readonly user: { readonly email: string; readonly displayName: string };
    };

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
    const service = new UserAuthService(repository as never, repository as never, config as never);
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
    const service = new UserAuthService(repository as never, repository as never, config as never);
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
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const persistenceError = new Error("database connection lost");
    forkedEntityManager.persistAndFlush.mockRejectedValueOnce(persistenceError);

    await expect(service.register("user@example.com", "password123", "홍길동")).rejects.toBe(
      persistenceError,
    );
  });

  it("logs in with correct credentials", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    const result = await service.login("user@example.com", "password123");

    expect(result.accessToken.split(".")).toHaveLength(3);
    expect(result.user.email).toBe("user@example.com");
  });

  it("rejects login with wrong password", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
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
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const loginResult = await service.register("user@example.com", "password123", "홍길동");
    const savedUser: unknown = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0];
    forkedRepository.findOne.mockResolvedValue(savedUser);

    const identity = await service.authenticate(`Bearer ${loginResult.accessToken}`);

    expect(identity.email).toBe("user@example.com");
    expect(identity.displayName).toBe("홍길동");
  });

  it("허용 기간 동안 legacy access JWT를 Bearer 경계에서만 허용하고 refresh에서는 거부한다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const savedUser = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0] as { id: string } | undefined;
    if (savedUser === undefined) throw new Error("등록 사용자가 생성되어야 합니다.");
    forkedRepository.findOne.mockResolvedValue(savedUser);
    const legacyToken = signLegacyAccessToken({
      userId: savedUser.id,
      email: session.user.email,
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const refreshRecordCount = persistedRefreshRecords.size;

    await expect(service.authenticate(`Bearer ${legacyToken}`)).resolves.toMatchObject({ id: savedUser.id });
    await expect(service.refresh(legacyToken)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(persistedRefreshRecords.size).toBe(refreshRecordCount);
  });

  it("만료된 legacy access JWT를 Bearer 경계에서 거부한다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const savedUser = forkedEntityManager.persistAndFlush.mock.calls[0]?.[0] as { id: string } | undefined;
    if (savedUser === undefined) throw new Error("등록 사용자가 생성되어야 합니다.");
    forkedRepository.findOne.mockResolvedValue(savedUser);
    const legacyToken = signLegacyAccessToken({
      userId: savedUser.id,
      email: session.user.email,
      exp: Math.floor(Date.now() / 1000) - 1,
    });

    await expect(service.authenticate(`Bearer ${legacyToken}`)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects authentication without token", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);

    await expect(service.authenticate(undefined)).rejects.toThrow("인증 토큰이 필요합니다");
  });

  it("returns null when optional authentication has no bearer token", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);

    await expect(service.authenticateOptional(undefined)).resolves.toBeNull();
  });

  it("rejects authentication with invalid token", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);

    await expect(service.authenticate("Bearer invalid.token.value")).rejects.toThrow(
      "인증 토큰이 올바르지 않습니다",
    );
  });

  it("issues distinct short-lived access and long-lived refresh tokens", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);

    const result = await service.register("user@example.com", "password123", "홍길동");

    expect(result.accessToken).not.toBe(result.refreshToken);
    expect(result.refreshToken.split(".")).toHaveLength(3);
    expect(new Date(result.expiresAt).getTime()).toBeLessThan(new Date(result.refreshExpiresAt).getTime());
    expect(decodeJwtPayload(result.accessToken)).toMatchObject({ typ: "access", aud: "user-api" });
    expect(decodeJwtPayload(result.refreshToken)).toMatchObject({ typ: "refresh", aud: "user-refresh" });
  });

  it("rotates a refresh token once and rejects its replay", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const authService = service as unknown as {
      refresh(refreshToken: string): Promise<{
        readonly accessToken: string;
        readonly refreshToken: string;
      }>;
    };
    const session = (await service.register("user@example.com", "password123", "홍길동")) as unknown as {
      readonly accessToken: string;
      readonly refreshToken: string;
    };
    const initialRefreshRecord = persistedRefreshRecord;

    const rotated = await authService.refresh(session.refreshToken);

    expect(rotated.accessToken).not.toBe(session.accessToken);
    expect(rotated.refreshToken).not.toBe(session.refreshToken);
    expect(persistedRefreshRecord?.familyId).toBe(initialRefreshRecord?.familyId);
    await expect(authService.refresh(session.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("allows only one contender to rotate the same refresh credential through the atomic update", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const initialRefreshRecord = persistedRefreshRecord;
    if (initialRefreshRecord === null) throw new Error("refresh token 레코드가 생성되어야 합니다.");

    forkedEntityManager.nativeUpdate.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const results = await Promise.allSettled([
      service.refresh(session.refreshToken),
      service.refresh(session.refreshToken),
    ]);

    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<UserAuthService["refresh"]>>> => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(UnauthorizedException);
    expect((rejected[0]?.reason as UnauthorizedException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(forkedEntityManager.nativeUpdate).toHaveBeenCalledTimes(2);
    expect(forkedEntityManager.nativeUpdate).toHaveBeenNthCalledWith(
      1,
      UserRefreshToken,
      expect.objectContaining({
        tokenHash: initialRefreshRecord.tokenHash,
        revokedAt: null,
        expiresAt: { $gt: expect.any(Date) },
      }),
      expect.objectContaining({ revokedAt: expect.any(Date), replacedAt: expect.any(Date) }),
    );
  });

  it("rejects access tokens at the refresh boundary and refresh tokens at bearer boundaries", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const authService = service as unknown as {
      refresh(refreshToken: string): Promise<unknown>;
    };
    const session = (await service.register("user@example.com", "password123", "홍길동")) as unknown as {
      readonly accessToken: string;
      readonly refreshToken: string;
    };

    await expect(authService.refresh(session.accessToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.authenticate(`Bearer ${session.refreshToken}`)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("returns the canonical unauthorized envelope for malformed and expired refresh credentials", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const authService = service as unknown as { refresh(refreshToken: string): Promise<unknown> };
    const malformedError = await authService.refresh("not-a-token").then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(malformedError).toBeInstanceOf(UnauthorizedException);
    if (!(malformedError instanceof UnauthorizedException)) throw new Error("잘못된 refresh token은 401이어야 합니다.");

    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    new GlobalExceptionFilter().catch(malformedError, { switchToHttp: () => ({ getResponse: () => response }) } as never);
    expect(response.json).toHaveBeenCalledWith({
      error: { code: "UNAUTHORIZED", message: "인증 토큰이 올바르지 않습니다.", details: [] },
    });

    jest.useFakeTimers();
    const session = await service.register("user@example.com", "password123", "홍길동");
    jest.advanceTimersByTime(2_592_001_000);
    await expect(authService.refresh(session.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    jest.useRealTimers();
  });

  it("refresh credential은 8 KiB까지 JWT 검증 경계에 전달하고 초과하면 파싱 전에 표준 401로 거부한다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const verify = jest.spyOn(service as unknown as { verify(token: string): unknown }, "verify");
    const atLimit = `${"x".repeat(MAX_REFRESH_TOKEN_CHARACTER_LENGTH - 4)}.x.x`;
    const overLimit = "x".repeat(MAX_REFRESH_TOKEN_CHARACTER_LENGTH + 1);

    await expect(service.refresh(atLimit)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).toHaveBeenCalledWith(atLimit);

    verify.mockClear();
    await expect(service.refresh(overLimit)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).not.toHaveBeenCalled();
  });

  it("logout은 8 KiB 초과 refresh credential을 JWT 검증 없이 조용히 무시한다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const verify = jest.spyOn(service as unknown as { verify(token: string): unknown }, "verify");
    const atLimit = `${"x".repeat(MAX_REFRESH_TOKEN_CHARACTER_LENGTH - 4)}.x.x`;
    const overLimit = "x".repeat(MAX_REFRESH_TOKEN_CHARACTER_LENGTH + 1);

    await expect(service.logout(atLimit)).resolves.toBeUndefined();
    expect(verify).toHaveBeenCalledWith(atLimit);

    verify.mockClear();
    await expect(service.logout(overLimit)).resolves.toBeUndefined();
    expect(verify).not.toHaveBeenCalled();
    expect(forkedEntityManager.transactional).not.toHaveBeenCalled();
  });

  it("revokes a refresh token on logout without disclosing repeated logout validity", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const authService = service as unknown as {
      refresh(refreshToken: string): Promise<unknown>;
      logout(refreshToken: string): Promise<void>;
    };
    const session = (await service.register("user@example.com", "password123", "홍길동")) as unknown as {
      readonly refreshToken: string;
    };

    await expect(authService.logout(session.refreshToken)).resolves.toBeUndefined();
    await expect(authService.logout(session.refreshToken)).resolves.toBeUndefined();
    await expect(authService.refresh(session.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("만료된 refresh JWT로 logout해도 같은 family의 활성 레코드를 revoke하지 않는다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const rotated = await service.refresh(session.refreshToken);
    const activeRecord = persistedRefreshRecord;
    if (activeRecord === null) throw new Error("회전된 refresh token 레코드가 생성되어야 합니다.");

    const expiredAt = new Date((decodeJwtPayload(session.refreshToken) as { readonly exp: number }).exp * 1000 + 1_000);
    activeRecord.expiresAt = new Date(expiredAt.getTime() + 60_000);
    forkedEntityManager.findOne.mockClear();
    forkedEntityManager.nativeUpdate.mockClear();
    jest.useFakeTimers();
    jest.setSystemTime(expiredAt);
    try {
      await expect(service.logout(session.refreshToken)).resolves.toBeUndefined();
    } finally {
      jest.useRealTimers();
    }

    expect(forkedEntityManager.findOne).not.toHaveBeenCalled();
    expect(forkedEntityManager.nativeUpdate).not.toHaveBeenCalled();
    expect(activeRecord.revokedAt).toBeNull();
    expect(rotated.refreshToken).toEqual(expect.any(String));
  });

  it("만료된 refresh 레코드로 logout해도 같은 family의 활성 refresh token을 revoke하지 않는다", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const expiredRecord = persistedRefreshRecord;
    if (expiredRecord === null) throw new Error("초기 refresh token 레코드가 생성되어야 합니다.");
    const rotated = await service.refresh(session.refreshToken);
    const activeRecord = persistedRefreshRecord;
    if (activeRecord === null) throw new Error("회전된 refresh token 레코드가 생성되어야 합니다.");
    expiredRecord.expiresAt = new Date(Date.now() - 1_000);
    forkedEntityManager.nativeUpdate.mockClear();

    await expect(service.logout(session.refreshToken)).resolves.toBeUndefined();

    expect(activeRecord.familyId).toBe(expiredRecord.familyId);
    expect(activeRecord.revokedAt).toBeNull();
    expect(forkedEntityManager.nativeUpdate).not.toHaveBeenCalled();
    await expect(service.refresh(rotated.refreshToken)).resolves.toEqual(expect.objectContaining({ refreshToken: expect.any(String) }));
  });

  it("locks an already-rotated refresh record then revokes every active token in its family on logout", async () => {
    const service = new UserAuthService(repository as never, repository as never, config as never);
    const session = await service.register("user@example.com", "password123", "홍길동");
    const initialRefreshRecord = persistedRefreshRecord;
    if (initialRefreshRecord === null) throw new Error("refresh token 레코드가 생성되어야 합니다.");

    const rotated = await service.refresh(session.refreshToken);
    const rotatedRefreshRecord = persistedRefreshRecord;
    if (rotatedRefreshRecord === null) throw new Error("회전된 refresh token 레코드가 생성되어야 합니다.");

    await service.logout(session.refreshToken);

    expect(rotatedRefreshRecord.familyId).toBe(initialRefreshRecord.familyId);
    expect(forkedEntityManager.findOne).toHaveBeenLastCalledWith(
      UserRefreshToken,
      expect.objectContaining({ tokenHash: expect.any(String) }),
      expect.objectContaining({ lockMode: expect.anything() }),
    );
    expect(forkedEntityManager.nativeUpdate).toHaveBeenLastCalledWith(
      UserRefreshToken,
      expect.objectContaining({
        familyId: initialRefreshRecord.familyId,
        revokedAt: null,
        expiresAt: { $gt: expect.any(Date) },
      }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
    await expect(service.refresh(rotated.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

function decodeJwtPayload(token: string): unknown {
  const encodedPayload = token.split(".")[1];
  if (encodedPayload === undefined) throw new Error("JWT payload가 없습니다.");
  return JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as unknown;
}

function signLegacyAccessToken(payload: { readonly userId: string; readonly email: string; readonly exp: number }): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", "test-user-session-secret-that-is-at-least-32-characters")
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}
