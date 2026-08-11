import { validateEnv } from "./env.schema";

const requiredEnv = {
  DATABASE_URL: "postgresql://jobcodi:jobcodi@localhost:5432/jobcodi",
};

describe("validateEnv", () => {
  it.each([
    ["누락된 값", undefined],
    ["32자 미만 값", "too-short-user-session-secret"],
  ])("production에서 USER_SESSION_SECRET %s을 거부한다", (_description, secret) => {
    expect(() =>
      validateEnv({
        ...requiredEnv,
        NODE_ENV: "production",
        ...(secret === undefined ? {} : { USER_SESSION_SECRET: secret }),
      }),
    ).toThrow("USER_SESSION_SECRET");
  });

  it("production에서 32자 이상의 USER_SESSION_SECRET을 허용한다", () => {
    expect(() =>
      validateEnv({
        ...requiredEnv,
        NODE_ENV: "production",
        USER_SESSION_SECRET: "a".repeat(32),
      }),
    ).not.toThrow();
  });

  it.each(["development", "test"])(
    "%s에서 USER_SESSION_SECRET 없이 기존 설정을 허용한다",
    (nodeEnv) => {
      expect(() => validateEnv({ ...requiredEnv, NODE_ENV: nodeEnv })).not.toThrow();
    },
  );

  it("access와 refresh token TTL 기본값을 분리한다", () => {
    const env = validateEnv({ ...requiredEnv, USER_SESSION_SECRET: "a".repeat(32) });

    expect(env.USER_ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(env.USER_REFRESH_TOKEN_TTL_SECONDS).toBe(2_592_000);
  });
});
