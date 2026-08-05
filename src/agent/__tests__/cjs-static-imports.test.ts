import { describe, expect, it } from "vitest";
import { createMcpHandler } from "@theorvane/type-mcp/http";
import { createLangChainTools } from "@theorvane/type-mcp/langchain";
import { createMcpServer } from "@theorvane/type-mcp/legacy";
import { Agent, buildAgent, toLangChainTools } from "@theorvane/type-chain/legacy";

describe("CJS static import compatibility", () => {
  it("loads TypeMCP and TypeChain public helpers as callable exports", () => {
    expect(createMcpHandler).toBeTypeOf("function");
    expect(createLangChainTools).toBeTypeOf("function");
    expect(createMcpServer).toBeTypeOf("function");
    expect(toLangChainTools).toBeTypeOf("function");
    expect(Agent).toBeTypeOf("function");
    expect(buildAgent).toBeTypeOf("function");
  });
});
