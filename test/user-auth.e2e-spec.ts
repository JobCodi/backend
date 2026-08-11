import "reflect-metadata";
import { createHmac, randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

interface AuthSessionResponse {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: string;
  readonly refreshExpiresAt: string;
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly displayName: string;
  };
}

const UNAUTHORIZED_ENVELOPE = {
  error: {
    code: "UNAUTHORIZED",
    message: "인증 토큰이 올바르지 않습니다.",
    details: [],
  },
};

describe("User auth refresh and logout (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env["NODE_ENV"] = "test";
    process.env["USER_SESSION_SECRET"] = "e2e-test-user-session-secret-at-least-32-characters";

    const { AppModule } = await import("../src/app.module.js");
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
    }
  });

  it("등록·로그인 세션의 refresh를 회전하고 응답 계약을 반환한다", async () => {
    const registered = await register();
    expectAuthSession(registered);

    const loggedIn = await login(registered.user.email);
    expectAuthSession(loggedIn);

    const refreshed = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: loggedIn.refreshToken })
      .expect(201);

    expectAuthSession(refreshed.body);
    expect(refreshed.body.refreshToken).not.toBe(loggedIn.refreshToken);
    expect(refreshed.body.accessToken).not.toBe(loggedIn.accessToken);
    expect(refreshed.body.user).toEqual(loggedIn.user);
  });

  it("이미 회전된 refresh credential의 재사용은 표준 401 envelope를 반환한다", async () => {
    const session = await register();

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken })
      .expect(201);

    const replay = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken })
      .expect(401);

    expect(replay.body).toEqual(UNAUTHORIZED_ENVELOPE);
  });

  it("형식이 잘못된 refresh credential은 표준 401 envelope를 반환한다", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: "malformed-refresh-credential" })
      .expect(401);

    expect(response.body).toEqual(UNAUTHORIZED_ENVELOPE);
  });

  it("만료 전 legacy access JWT는 Bearer API에서만 허용하고 refresh 및 만료 뒤에는 거부한다", async () => {
    const session = await register();
    const legacyToken = signLegacyAccessToken({
      userId: session.user.id,
      email: session.user.email,
      exp: Math.floor(Date.now() / 1000) + 60,
    });

    const authenticated = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${legacyToken}`)
      .expect(200);
    expect(authenticated.body).toEqual({ user: session.user });

    const refresh = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: legacyToken })
      .expect(401);
    expect(refresh.body).toEqual(UNAUTHORIZED_ENVELOPE);

    const expiredLegacyToken = signLegacyAccessToken({
      userId: session.user.id,
      email: session.user.email,
      exp: Math.floor(Date.now() / 1000) - 1,
    });
    const expired = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${expiredLegacyToken}`)
      .expect(401);
    expect(expired.body.error).toEqual(
      expect.objectContaining({ code: "UNAUTHORIZED", details: [] }),
    );
  });

  it.each(["", "x".repeat(8_193)])("빈 값과 길이 초과 refresh credential도 표준 401 envelope를 반환한다", async (refreshToken) => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken })
      .expect(401);

    expect(response.body).toEqual(UNAUTHORIZED_ENVELOPE);
  });

  it("logout은 204를 반환하고 credential을 무효화하며 반복 호출로 유효성을 노출하지 않는다", async () => {
    const session = await register();

    const firstLogout = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .send({ refreshToken: session.refreshToken })
      .expect(204);
    const repeatedLogout = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .send({ refreshToken: session.refreshToken })
      .expect(204);

    expect(firstLogout.text).toBe("");
    expect(repeatedLogout.text).toBe("");

    const refreshAfterLogout = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken })
      .expect(401);

    expect(refreshAfterLogout.body).toEqual(UNAUTHORIZED_ENVELOPE);
  });

  it.each(["", "malformed-refresh-credential", "x".repeat(8_193)])(
    "logout은 잘못된 문자열 refresh credential의 유효성을 공개하지 않는다",
    async (refreshToken) => {
      const response = await request(app.getHttpServer())
        .post("/api/v1/auth/logout")
        .send({ refreshToken })
        .expect(204);

      expect(response.text).toBe("");
    },
  );

  it("회전과 logout이 경합해도 logout 완료 뒤 같은 family의 새 refresh token은 사용할 수 없다", async () => {
    const session = await register();

    const [refreshResult] = await Promise.allSettled([
      request(app.getHttpServer()).post("/api/v1/auth/refresh").send({ refreshToken: session.refreshToken }),
      request(app.getHttpServer()).post("/api/v1/auth/logout").send({ refreshToken: session.refreshToken }),
    ]);

    if (refreshResult.status === "fulfilled" && refreshResult.value.status === 201) {
      const refreshAfterLogout = await request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: (refreshResult.value.body as AuthSessionResponse).refreshToken })
        .expect(401);
      expect(refreshAfterLogout.body).toEqual(UNAUTHORIZED_ENVELOPE);
    }

    const originalRefreshAfterLogout = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken })
      .expect(401);
    expect(originalRefreshAfterLogout.body).toEqual(UNAUTHORIZED_ENVELOPE);
  });

  async function register(): Promise<AuthSessionResponse> {
    const suffix = randomUUID();
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `e2e-${suffix}@example.test`,
        password: "test-password-1234",
        displayName: "E2E Test User",
      })
      .expect(201);
    return response.body as AuthSessionResponse;
  }

  async function login(email: string): Promise<AuthSessionResponse> {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email, password: "test-password-1234" })
      .expect(201);
    return response.body as AuthSessionResponse;
  }
});

function expectAuthSession(value: unknown): asserts value is AuthSessionResponse {
  expect(value).toEqual(
    expect.objectContaining({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresAt: expect.any(String),
      refreshExpiresAt: expect.any(String),
      user: expect.objectContaining({
        id: expect.any(String),
        email: expect.any(String),
        displayName: expect.any(String),
      }),
    }),
  );
}

function signLegacyAccessToken(payload: { readonly userId: string; readonly email: string; readonly exp: number }): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", "e2e-test-user-session-secret-at-least-32-characters")
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}
