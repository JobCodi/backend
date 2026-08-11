import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/postgresql";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../config/env.schema";
import { DuplicateEmailException } from "../../common/exceptions/domain.exception";
import { User } from "./entities/user.entity";

const scrypt = promisify(scryptCallback);
const SCRYPT_KEY_LENGTH = 64;

interface SessionPayload {
  readonly userId: string;
  readonly email: string;
  readonly exp: number;
}

export interface UserIdentity {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

export interface UserLoginResult {
  readonly accessToken: string;
  readonly expiresAt: string;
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
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  async register(email: string, password: string, displayName: string): Promise<UserLoginResult> {
    const normalized = normalizeEmail(email);
    const existing = await this.userRepository().findOne({ email: normalized });
    if (existing !== null) {
      throw new DuplicateEmailException();
    }

    const user = new User();
    user.email = normalized;
    user.displayName = displayName.trim();
    user.passwordHash = await this.hashPassword(password);

    const em = this.users.getEntityManager().fork({ clear: true });
    try {
      await em.persistAndFlush(user);
    } catch (error) {
      if (isPostgreSqlUniqueViolation(error)) throw new DuplicateEmailException();
      throw error;
    }

    return this.issueSession(user);
  }

  async login(email: string, password: string): Promise<UserLoginResult> {
    const user = await this.userRepository().findOne({ email: normalizeEmail(email) });
    if (user === null || !user.isActive || !(await this.verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException("이메일 또는 비밀번호가 올바르지 않습니다.");
    }
    return this.issueSession(user);
  }

  async authenticateOptional(authorization: string | undefined): Promise<UserIdentity | null> {
    if (authorization === undefined || authorization.trim() === "") {
      return null;
    }
    return this.authenticate(authorization);
  }

  async authenticate(authorization: string | undefined): Promise<UserIdentity> {
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token === undefined) throw new UnauthorizedException("인증 토큰이 필요합니다.");
    const payload = this.verify(token);
    if (payload.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException("세션이 만료되었습니다.");
    const user = await this.userRepository().findOne({ id: payload.userId });
    if (user === null || !user.isActive) throw new UnauthorizedException("사용자를 찾을 수 없습니다.");
    return { id: user.id, email: user.email, displayName: user.displayName };
  }

  private issueSession(user: User): UserLoginResult {
    const now = Math.floor(Date.now() / 1000);
    const ttl = this.configService.get("USER_SESSION_TTL_SECONDS", { infer: true });
    const expiresAtSeconds = now + ttl;
    const payload: SessionPayload = { userId: user.id, email: user.email, exp: expiresAtSeconds };
    const accessToken = this.sign(payload);
    return {
      accessToken,
      expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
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

  private verify(token: string): SessionPayload {
    const [encodedHeader, encodedPayload, signature] = token.split(".");
    if (
      encodedHeader === undefined ||
      encodedPayload === undefined ||
      signature === undefined
    ) {
      throw new UnauthorizedException("인증 토큰이 올바르지 않습니다.");
    }
    const expected = createHmac("sha256", this.requireSessionSecret())
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const received = Buffer.from(signature, "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new UnauthorizedException("인증 토큰이 올바르지 않습니다.");
    }
    try {
      const payload: unknown = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("userId" in payload) ||
        !("email" in payload) ||
        !("exp" in payload) ||
        typeof payload.userId !== "string" ||
        typeof payload.email !== "string" ||
        typeof payload.exp !== "number"
      ) {
        throw new UnauthorizedException("인증 토큰이 올바르지 않습니다.");
      }
      return { userId: payload.userId, email: normalizeEmail(payload.email), exp: payload.exp };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException("인증 토큰이 올바르지 않습니다.");
    }
  }
}
