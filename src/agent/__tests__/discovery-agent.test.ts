import { afterEach, describe, expect, it, vi } from "vitest";
import type { JobQueryPort } from "../../job-mcp/index.js";
import type { GoalInput } from "../../contracts/index.js";
import { createDiscoveryAgent } from "../discovery-agent.js";
import { DISCOVERY_AGENT_SYSTEM_PROMPT, buildSystemPrompt } from "../prompts.js";
import type { DiscoveryAgentInput } from "../types.js";

const goalInput: GoalInput = {
  companySizes: ["MID"],
  jobFamily: "DEV",
  roles: [],
  experienceLevel: "ENTRY",
  regions: ["SEOUL"],
  employmentTypes: ["FULL_TIME"],
  targetStartAt: null,
  workModes: [],
  workScheduleFlags: [],
  exclusionFlags: [],
  includeStretchJobs: false,
};

const noopJobQueryPort: JobQueryPort = {
  count: async () => 0,
  search: async () => ({ items: [], nextCursor: null, hasMore: false }),
  get: async () => null,
  taxonomy: async () => [],
};

function initialInput(): DiscoveryAgentInput {
  return {
    goalInput,
    turnIndex: 0,
    filledSlots: [],
    criteriaDraft: {},
    criteriaSources: {},
    history: [],
    latestAnswer: null,
    mustCommit: false,
  };
}

describe("createDiscoveryAgent — credential detection (no network in this environment)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("instructs an LLM not to solicit unrelated conversation or sensitive data", () => {
    const prompt = buildSystemPrompt(initialInput());

    expect(prompt).toContain("채용 조건과 무관한 대화를 유도하지 않는다.");
    expect(prompt).toContain("연락처, 인증정보, 비밀번호 같은 민감정보를 요청하거나 기록하지 않는다.");
  });

  it("keeps a static decorator system prompt with discovery guardrails", () => {
    expect(DISCOVERY_AGENT_SYSTEM_PROMPT).toContain("채용 조건과 무관한 대화를 유도하지 않는다.");
    expect(DISCOVERY_AGENT_SYSTEM_PROMPT).toContain(
      "연락처, 인증정보, 비밀번호 같은 민감정보를 요청하거나 기록하지 않는다.",
    );
    expect(buildSystemPrompt(initialInput())).toBe(DISCOVERY_AGENT_SYSTEM_PROMPT);
  });

  it("routes straight to the fallback flow when no API key is configured, without attempting a network call", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");

    const agent = createDiscoveryAgent({ jobQueryPort: noopJobQueryPort });
    const outcome = await agent.runTurn(initialInput());

    expect(outcome.kind).toBe("turn");
    if (outcome.kind !== "turn") throw new Error("expected a turn");
    expect(outcome.fallback).toBe(true);
    expect(outcome.turn.index).toBe(1);
  });

  it("also falls back for the openai provider when OPENAI_API_KEY is blank", async () => {
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "");

    const agent = createDiscoveryAgent({ jobQueryPort: noopJobQueryPort });
    const outcome = await agent.runTurn(initialInput());

    expect(outcome.fallback).toBe(true);
  });
});
