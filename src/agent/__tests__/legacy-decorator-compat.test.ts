import { describe, expect, it } from "vitest";
import { buildAgent, getToolDefinitions } from "@theorvane/type-chain/legacy";
import { buildDiscoveryAgent, DiscoveryAgent, createDiscoveryToolState } from "../tools.js";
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

  it("builds a LangChain agent directly from the decorated DiscoveryAgent class", async () => {
    const agent = await buildDiscoveryAgent({
      model: "gpt-4.1-mini",
      state: createDiscoveryToolState(),
      jobQueryPort: noopJobQueryPort,
    });

    expect(agent).toEqual(
      expect.objectContaining({
        invoke: expect.any(Function),
      }),
    );
  });
});
