import { describe, expect, it } from "vitest";
import { Agent, buildAgent, getToolDefinitions } from "@theorvane/type-chain/legacy";
import { DiscoveryAgent, createDiscoveryToolState } from "../tools.js";
import type { JobQueryPort } from "../../job-mcp/index.js";

const noopJobQueryPort: JobQueryPort = {
  count: async () => 0,
  search: async () => ({ items: [], nextCursor: null, hasMore: false }),
  get: async () => null,
  taxonomy: async () => [],
};

describe("legacy CJS decorator compatibility", () => {
  it("registers the discovery agent through TypeChain @Agent and @Tool metadata", () => {
    const definitions = getToolDefinitions(new DiscoveryAgent(createDiscoveryToolState(), noopJobQueryPort));

    expect(definitions.map((definition) => definition.name)).toEqual([
      "record_answer",
      "ask_question",
      "commit_criteria",
      "count_jobs",
      "list_taxonomy",
    ]);
  });

  it("requires an @Agent-decorated class when building the LangChain agent", async () => {
    class Undecorated {
      async noop() {
        return { ok: true };
      }
    }

    await expect(buildAgent(new Undecorated(), { model: {} })).rejects.toThrow(/@Agent/);
  });

  it("builds a LangChain agent from the TypeChain discovery agent class", async () => {
    class TurnDiscoveryAgent extends DiscoveryAgent {}
    Agent({ systemPrompt: "상담 조건을 좁히는 에이전트입니다." })(TurnDiscoveryAgent);

    const agent = await buildAgent(new TurnDiscoveryAgent(createDiscoveryToolState(), noopJobQueryPort), {
      model: "gpt-4.1-mini",
    });

    expect(agent).toEqual(
      expect.objectContaining({
        invoke: expect.any(Function),
      }),
    );
  });
});
