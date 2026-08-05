import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/postgresql";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../config/env.schema";
import { AdminUnauthorizedException } from "../../common/exceptions/domain.exception";
import { AdminUser } from "./entities/admin-user.entity";

const scrypt = promisify(scryptCallback);
const SCRYPT_KEY_LENGTH = 64;

interface SessionPayload {
  readonly email: string;
  readonly exp: number;
}

export interface AdminIdentity {
  readonly email: string;
}

export interface AdminLoginResult {
  readonly accessToken: string;
  readonly expiresAt: string;
  readonly admin: AdminIdentity;
}

function base64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class AdminAuthService implements OnModuleInit {
  constructor(
    @InjectRepository(AdminUser) private readonly adminUsers: EntityRepository<AdminUser>,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    const email = normalizeEmail(this.configService.get("ADMIN_BOOTSTRAP_EMAIL", { infer: true }));
    const password = this.configService.get("ADMIN_BOOTSTRAP_PASSWORD", { infer: true });
    if (email.length === 0 && password.length === 0) return;
    if (email.length === 0 || password.length < 16) {
      throw new Error("ADMIN_BOOTSTRAP_EMAIL and a 16+ character ADMIN_BOOTSTRAP_PASSWORD are required together.");
    }
    this.requireSessionSecret();
    const em = this.adminUsers.getEntityManager().fork({ clear: true });
    const existing = await em.getRepository(AdminUser).findOne({ email });
    if (existing !== null) return;

    const admin = new AdminUser();
    admin.email = email;
    admin.passwordHash = await this.hashPassword(password);
    await em.persistAndFlush(admin);
  }

  async login(email: string, password: string): Promise<AdminLoginResult> {
    const admin = await this.adminRepository().findOne({ email: normalizeEmail(email) });
    if (admin === null || !admin.isActive || !(await this.verifyPassword(password, admin.passwordHash))) {
      throw new AdminUnauthorizedException();
    }
    const now = Math.floor(Date.now() / 1000);
    const expiresAtSeconds = now + this.configService.get("ADMIN_SESSION_TTL_SECONDS", { infer: true });
    const payload: SessionPayload = { email: admin.email, exp: expiresAtSeconds };
    const accessToken = this.sign(payload);
    return { accessToken, expiresAt: new Date(expiresAtSeconds * 1000).toISOString(), admin: { email: admin.email } };
  }

  async authenticate(authorization: string | undefined): Promise<AdminIdentity> {
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token === undefined) throw new AdminUnauthorizedException();
    const payload = this.verify(token);
    if (payload.exp <= Math.floor(Date.now() / 1000)) throw new AdminUnauthorizedException();
    const admin = await this.adminRepository().findOne({ email: payload.email });
    if (admin === null || !admin.isActive) throw new AdminUnauthorizedException();
    return { email: admin.email };
  }

  private adminRepository(): EntityRepository<AdminUser> {
    return this.adminUsers.getEntityManager().fork({ clear: true }).getRepository(AdminUser);
  }

  private requireSessionSecret(): string {
    const secret = this.configService.get("ADMIN_SESSION_SECRET", { infer: true });
    if (secret.length < 32) throw new Error("ADMIN_SESSION_SECRET must be at least 32 characters.");
    return secret;
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString("base64url");
    const derived = await scrypt(password, salt, SCRYPT_KEY_LENGTH) as Buffer;
    return `scrypt$${salt}$${derived.toString("base64url")}`;
  }

  private async verifyPassword(password: string, storedHash: string): Promise<boolean> {
    const [algorithm, salt, encodedHash] = storedHash.split("$");
    if (algorithm !== "scrypt" || salt === undefined || encodedHash === undefined) return false;
    const expected = Buffer.from(encodedHash, "base64url");
    const actual = await scrypt(password, salt, expected.length) as Buffer;
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private sign(payload: SessionPayload): string {
    const encodedHeader = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const encodedPayload = base64Url(JSON.stringify(payload));
    const signature = createHmac("sha256", this.requireSessionSecret()).update(`${encodedHeader}.${encodedPayload}`).digest("base64url");
    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }

  private verify(token: string): SessionPayload {
    const [encodedHeader, encodedPayload, signature] = token.split(".");
    if (encodedHeader === undefined || encodedPayload === undefined || signature === undefined) throw new AdminUnauthorizedException();
    const expected = createHmac("sha256", this.requireSessionSecret()).update(`${encodedHeader}.${encodedPayload}`).digest();
    const received = Buffer.from(signature, "base64url");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new AdminUnauthorizedException();
    try {
      const payload: unknown = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
      if (typeof payload !== "object" || payload === null || !("email" in payload) || !("exp" in payload) || typeof payload.email !== "string" || typeof payload.exp !== "number") {
        throw new AdminUnauthorizedException();
      }
      return { email: normalizeEmail(payload.email), exp: payload.exp };
    } catch (error) {
      if (error instanceof AdminUnauthorizedException) throw error;
      throw new AdminUnauthorizedException();
    }
  }
}
