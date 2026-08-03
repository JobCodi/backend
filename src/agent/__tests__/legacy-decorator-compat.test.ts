import { describe, expect, it } from "vitest";
import { getToolDefinitions } from "@theorvane/type-chain/legacy";
import { createDiscoveryToolState, DiscoveryTools } from "../tools.js";

describe("legacy CJS decorator compatibility", () => {
  it("registers discovery tools through the TypeChain legacy registry", () => {
    const definitions = getToolDefinitions(new DiscoveryTools(createDiscoveryToolState()));

    expect(definitions.map((definition) => definition.name)).toEqual([
      "record_answer",
      "ask_question",
      "commit_criteria",
    ]);
  });
});
