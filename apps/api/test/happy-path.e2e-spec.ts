import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

/**
 * End-to-end happy path: POST /sessions → answer 5 fixed-flow turns →
 * criteria_ready → POST /criteria/confirm → poll GET /feed until ready,
 * using the fallback LLM path (no ANTHROPIC_API_KEY/OPENAI_API_KEY set)
 * and the mock-seed ingestion adapter (no external credentials either).
 *
 * REQUIRES A REACHABLE POSTGRES (`DATABASE_URL`) WITH MIGRATIONS APPLIED.
 * This suite is intentionally excluded from `pnpm test` (see
 * jest.config.js's `testPathIgnorePatterns`) and only runs via
 * `pnpm --filter @jobcodi/api test:e2e`. See the final report for exact local setup steps
 * (`docker compose up -d postgres` + `pnpm --filter @jobcodi/api migration:up`).
 */
describe("Happy path (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env["NODE_ENV"] = "test";
    process.env["ANTHROPIC_API_KEY"] = "";
    process.env["OPENAI_API_KEY"] = "";
    process.env["INGEST_MOCK_ENABLED"] = "true";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("walks goal input → 5 fallback turns → criteria confirm → scored feed", async () => {
    const server = app.getHttpServer();

    const created = await request(server)
      .post("/api/v1/sessions")
      .send({
        goalInput: {
          companySizes: ["MID", "LARGE"],
          jobFamily: "DEV",
          experienceLevel: "ENTRY",
          regions: ["SEOUL"],
          employmentTypes: ["FULL_TIME"],
        },
      })
      .expect(201);

    const sessionId: string = created.body.sessionId;
    expect(created.body.status).toBe("interviewing");
    expect(created.body.turn.index).toBe(1);

    let lastResponse = created.body;
    const choiceValues = ["BACKEND", "Java/Spring", "STABLE", "NONE", "TECH_FIT"];
    for (const [turnOffset, choiceValue] of choiceValues.entries()) {
      const response = await request(server)
        .post(`/api/v1/sessions/${sessionId}/turns`)
        .send({ turnIndex: turnOffset + 1, choiceValue })
        .expect(200);
      lastResponse = response.body;
    }

    expect(lastResponse.status).toBe("criteria_ready");
    expect(lastResponse.criteria.payload.jobFamily).toBe("DEV");

    const confirmed = await request(server).post(`/api/v1/sessions/${sessionId}/criteria/confirm`).expect(202);
    expect(confirmed.body.status).toBe("collecting");
    expect(typeof confirmed.body.feedId).toBe("string");

    let feedBody: { status: string; items?: unknown[] } = { status: "collecting" };
    for (let attempt = 0; attempt < 20 && feedBody.status === "collecting"; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const feedResponse = await request(server).get(`/api/v1/sessions/${sessionId}/feed`).expect(200);
      feedBody = feedResponse.body;
    }

    expect(feedBody.status).toBe("ready");
    expect(Array.isArray(feedBody.items)).toBe(true);
    expect((feedBody.items ?? []).length).toBeGreaterThan(0);
    for (const item of feedBody.items ?? []) {
      const feedItem = item as { reasons: unknown[] };
      expect(Array.isArray(feedItem.reasons)).toBe(true);
      expect(feedItem.reasons.length).toBeGreaterThan(0);
    }
  }, 30_000);
});
