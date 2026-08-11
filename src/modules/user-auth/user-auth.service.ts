import { createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { LockMode } from "@mikro-orm/core";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityManager, EntityRepository } from "@mikro-orm/postgresql";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../config/env.schema";
import { DuplicateEmailException } from "../../common/exceptions/domain.exception";
import { UserRefreshToken } from "./entities/user-refresh-token.entity";
import { User } from "./entities/user.entity";

const scrypt = promisify(scryptCallback);
const SCRYPT_KEY_LENGTH = 64;
const INVALID_TOKEN_MESSAGE = "인증 토큰이 올바르지 않습니다.";
/** 애플리케이션이 HMAC/JWT 처리 대상으로 허용하는 refresh credential의 최대 문자 수(8 KiB)다. */
export const MAX_REFRESH_TOKEN_CHARACTER_LENGTH = 8_192;

type TokenType = "access" | "refresh";

interface SessionPayload {
  readonly userId: string;
  readonly email: string;
  readonly exp: number;
  readonly typ: TokenType;
  readonly aud: "user-api" | "user-refresh";
  readonly jti: string;
}

interface LegacyAccessPayload {
  readonly userId: string;
  readonly email: string;
  readonly exp: number;
}

type VerifiedPayload =
  | { readonly kind: "current"; readonly payload: SessionPayload }
  | { readonly kind: "legacy"; readonly payload: LegacyAccessPayload };

export interface UserIdentity {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

export interface UserLoginResult {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: string;
  readonly refreshExpiresAt: string;
  readonly user: UserIdentity;
}

function base64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hasPostgreSqlUniqueViolationCode(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function isPostgreSqlUniqueViolation(error: unknown): boolean {
  return (
    hasPostgreSqlUniqueViolationCode(error) ||
    (typeof error === "object" && error !== null && "cause" in error && hasPostgreSqlUniqueViolationCode(error.cause))
  );
}

@Injectable()
export class UserAuthService {
  constructor(
    @InjectRepository(User) private readonly users: EntityRepository<User>,
    @InjectRepository(UserRefreshToken) private readonly refreshTokens: EntityRepository<UserRefreshToken>,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  async register(email: string, password: string, displayName: string): Promise<UserLoginResult> {
    const normalized = normalizeEmail(email);
    const existing = await this.userRepository().findOne({ email: normalized });
    if (existing !== null) throw new DuplicateEmailException();

    const user = new User();
    user.email = normalized;
    user.displayName = displayName.trim();
    user.passwordHash = await this.hashPassword(password);

    const em = this.users.getEntityManager().fork({ clear: true });
    try {
      return await em.transactional(async (transactionalEm) => {
        await transactionalEm.persistAndFlush(user);
        return this.issueSession(user, transactionalEm);
      });
    } catch (error) {
      if (isPostgreSqlUniqueViolation(error)) throw new DuplicateEmailException();
      throw error;
    }
  }

  async login(email: string, password: string): Promise<UserLoginResult> {
    const user = await this.userRepository().findOne({ email: normalizeEmail(email) });
    if (user === null || !user.isActive || !(await this.verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException("이메일 또는 비밀번호가 올바르지 않습니다.");
    }

    const em = this.refreshTokens.getEntityManager().fork({ clear: true });
    return em.transactional((transactionalEm) => this.issueSession(user, transactionalEm));
  }

  async refresh(refreshToken: string): Promise<UserLoginResult> {
    if (refreshToken.length > MAX_REFRESH_TOKEN_CHARACTER_LENGTH) throw this.invalidToken();
    const payload = this.verifyRefresh(refreshToken);
    const tokenHash = this.hashRefreshToken(refreshToken);
    const em = this.refreshTokens.getEntityManager().fork({ clear: true });

    return em.transactional(async (transactionalEm) => {
      const record = await transactionalEm.findOne(UserRefreshToken, { tokenHash }, { populate: ["user"] });
      const now = new Date();
      if (
        record === null ||
        record.user === null ||
        record.user.id !== payload.userId ||
        !record.user.isActive ||
        record.expiresAt.getTime() <= now.getTime() ||
        record.revokedAt !== null ||
        payload.exp <= Math.floor(now.getTime() / 1000)
      ) {
        throw this.invalidToken();
      }

      const affectedRows = await transactionalEm.nativeUpdate(
        UserRefreshToken,
        {
          tokenHash,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
        { revokedAt: now, replacedAt: now },
      );
      if (affectedRows !== 1) throw this.invalidToken();

      return this.issueSession(record.user, transactionalEm, record.familyId);
    });
  }

  async logout(refreshToken: string): Promise<void> {
    if (refreshToken.length > MAX_REFRESH_TOKEN_CHARACTER_LENGTH) return;
    let payload: SessionPayload;
    try {
      payload = this.verifyRefresh(refreshToken);
    } catch {
      return;
    }
    if (payload.exp <= Math.floor(Date.now() / 1000)) return;

    const em = this.refreshTokens.getEntityManager().fork({ clear: true });
    await em.transactional(async (transactionalEm) => {
      const record = await transactionalEm.findOne(
        UserRefreshToken,
        { tokenHash: this.hashRefreshToken(refreshToken), user: payload.userId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (record === null) return;

      const now = new Date();
      if (payload.exp <= Math.floor(now.getTime() / 1000) || record.expiresAt.getTime() <= now.getTime()) return;
      await transactionalEm.nativeUpdate(
        UserRefreshToken,
        { familyId: record.familyId, revokedAt: null, expiresAt: { $gt: now } },
        { revokedAt: now },
      );
    });
  }

  async authenticateOptional(authorization: string | undefined): Promise<UserIdentity | null> {
    if (authorization === undefined || authorization.trim() === "") return null;
    return this.authenticate(authorization);
  }

  async authenticate(authorization: string | undefined): Promise<UserIdentity> {
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token === undefined) throw new UnauthorizedException("인증 토큰이 필요합니다.");
    const payload = this.verifyAccess(token);
    if (payload.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException("세션이 만료되었습니다.");
    const user = await this.userRepository().findOne({ id: payload.userId });
    if (user === null || !user.isActive) throw new UnauthorizedException("사용자를 찾을 수 없습니다.");
    return { id: user.id, email: user.email, displayName: user.displayName };
  }

  private async issueSession(user: User, em: EntityManager, familyId: string = randomUUID()): Promise<UserLoginResult> {
    const now = Math.floor(Date.now() / 1000);
    const accessExpiresAtSeconds = now + this.configService.get("USER_ACCESS_TOKEN_TTL_SECONDS", { infer: true });
    const refreshExpiresAtSeconds = now + this.configService.get("USER_REFRESH_TOKEN_TTL_SECONDS", { infer: true });
    const accessToken = this.sign({
      userId: user.id,
      email: user.email,
      exp: accessExpiresAtSeconds,
      typ: "access",
      aud: "user-api",
      jti: randomBytes(16).toString("base64url"),
    });
    const refreshToken = this.sign({
      userId: user.id,
      email: user.email,
      exp: refreshExpiresAtSeconds,
      typ: "refresh",
      aud: "user-refresh",
      jti: randomBytes(16).toString("base64url"),
    });
    const refreshRecord = new UserRefreshToken();
    refreshRecord.user = user;
    refreshRecord.tokenHash = this.hashRefreshToken(refreshToken);
    refreshRecord.familyId = familyId;
    refreshRecord.expiresAt = new Date(refreshExpiresAtSeconds * 1000);
    em.persist(refreshRecord);
    return {
      accessToken,
      refreshToken,
      expiresAt: new Date(accessExpiresAtSeconds * 1000).toISOString(),
      refreshExpiresAt: new Date(refreshExpiresAtSeconds * 1000).toISOString(),
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  }

  private userRepository(): EntityRepository<User> {
    return this.users.getEntityManager().fork({ clear: true }).getRepository(User);
  }

  private requireSessionSecret(): string {
    const secret = this.configService.get("USER_SESSION_SECRET", { infer: true });
    if (secret.length < 32) throw new Error("USER_SESSION_SECRET must be at least 32 characters.");
    return secret;
  }

  private hashRefreshToken(token: string): string {
    return createHmac("sha256", this.requireSessionSecret()).update(token).digest("hex");
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString("base64url");
    const derived = (await scrypt(password, salt, SCRYPT_KEY_LENGTH)) as Buffer;
    return `scrypt$${salt}$${derived.toString("base64url")}`;
  }

  private async verifyPassword(password: string, storedHash: string): Promise<boolean> {
    const [algorithm, salt, encodedHash] = storedHash.split("$");
    if (algorithm !== "scrypt" || salt === undefined || encodedHash === undefined) return false;
    const expected = Buffer.from(encodedHash, "base64url");
    const actual = (await scrypt(password, salt, expected.length)) as Buffer;
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private sign(payload: SessionPayload): string {
    const encodedHeader = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const encodedPayload = base64Url(JSON.stringify(payload));
    const signature = createHmac("sha256", this.requireSessionSecret())
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest("base64url");
    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }

  private verifyAccess(token: string): SessionPayload | LegacyAccessPayload {
    const payload = this.verify(token);
    if (payload.kind === "legacy") return payload.payload;
    if (payload.payload.typ !== "access" || payload.payload.aud !== "user-api") throw this.invalidToken();
    return payload.payload;
  }

  private verifyRefresh(token: string): SessionPayload {
    const payload = this.verify(token);
    if (payload.kind !== "current" || payload.payload.typ !== "refresh" || payload.payload.aud !== "user-refresh") {
      throw this.invalidToken();
    }
    return payload.payload;
  }

  private verify(token: string): VerifiedPayload {
    const [encodedHeader, encodedPayload, signature, extra] = token.split(".");
    if (encodedHeader === undefined || encodedPayload === undefined || signature === undefined || extra !== undefined) {
      throw this.invalidToken();
    }
    const expected = createHmac("sha256", this.requireSessionSecret()).update(`${encodedHeader}.${encodedPayload}`).digest();
    const received = Buffer.from(signature, "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw this.invalidToken();
    try {
      const payload: unknown = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
      const legacyPayload = this.validateLegacyAccessPayload(payload);
      if (legacyPayload !== null) return { kind: "legacy", payload: legacyPayload };

      const currentPayload = this.validateCurrentSessionPayload(payload);
      if (currentPayload === null) throw this.invalidToken();
      return { kind: "current", payload: currentPayload };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw this.invalidToken();
    }
  }

  private validateLegacyAccessPayload(payload: unknown): LegacyAccessPayload | null {
    if (!isRecord(payload) || !hasOnlyKeys(payload, ["userId", "email", "exp"])) return null;
    if (typeof payload.userId !== "string" || typeof payload.email !== "string" || !isValidExpiration(payload.exp)) return null;
    return { userId: payload.userId, email: normalizeEmail(payload.email), exp: payload.exp };
  }

  private validateCurrentSessionPayload(payload: unknown): SessionPayload | null {
    if (!isRecord(payload) || !hasOnlyKeys(payload, ["userId", "email", "exp", "typ", "aud", "jti"])) return null;
    if (
      typeof payload.userId !== "string" || typeof payload.email !== "string" || !isValidExpiration(payload.exp) ||
      (payload.typ !== "access" && payload.typ !== "refresh") ||
      (payload.aud !== "user-api" && payload.aud !== "user-refresh") || typeof payload.jti !== "string" || payload.jti.length === 0
    ) return null;
    return {
      userId: payload.userId,
      email: normalizeEmail(payload.email),
      exp: payload.exp,
      typ: payload.typ,
      aud: payload.aud,
      jti: payload.jti,
    };
  }

  private invalidToken(): UnauthorizedException {
    return new UnauthorizedException(INVALID_TOKEN_MESSAGE);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actualKeys = Object.keys(value);
  return actualKeys.length === keys.length && actualKeys.every((key) => keys.includes(key));
}

function isValidExpiration(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
