import { createRequire } from "node:module";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { createAgent } from "langchain";
import { toLangChainTools } from "@theorvane/type-chain/legacy";
import { criteriaFromGoalInput, mergeCriteriaPatch, searchCriteriaSchema } from "../contracts/index.js";
import { JobMcpServer, type JobQueryPort } from "../job-mcp/index.js";
import { runFallbackTurn } from "./fallback.js";
import { hasCredentials, loadChatModel, resolveLlmConfigFromEnv } from "./llm-provider.js";
import { buildSystemPrompt } from "./prompts.js";
import { createDiscoveryToolState, DiscoveryTools } from "./tools.js";
import { DISCOVERY_SLOTS, type DiscoveryAgentInput, type DiscoveryAgentOutcome } from "./types.js";

const cjsRequire = createRequire(__filename);
const { createLangChainTools } = cjsRequire("@theorvane/type-mcp/langchain") as {
  readonly createLangChainTools: (
    serverClass: new (...args: readonly unknown[]) => object,
    options: { readonly resolver: { readonly resolve: () => object } },
  ) => Promise<readonly StructuredToolInterface[]>;
};

export interface DiscoveryAgentDeps {
  readonly jobQueryPort: JobQueryPort;
}

export interface DiscoveryAgentHandle {
  runTurn(input: DiscoveryAgentInput): Promise<DiscoveryAgentOutcome>;
}

/**
 * Creates the discovery-interview orchestrator that root `src`'s
 * `DiscoveryService` calls once per turn.
 *
 * Every call first checks for LLM credentials (`hasCredentials`) — a
 * config-only, network-free check exactly like `SourceAdapter.isEnabled()`.
 * Without credentials it goes straight to `runFallbackTurn()`, which is the
 * path this environment actually exercises. With credentials, it attempts
 * the real LangChain/TypeMCP agent and falls back on any error or a timeout
 * past `AI_TIMEOUT_MS` (conversation-design.md §8).
 */
export function createDiscoveryAgent(deps: DiscoveryAgentDeps): DiscoveryAgentHandle {
  return {
    async runTurn(input: DiscoveryAgentInput): Promise<DiscoveryAgentOutcome> {
      const config = resolveLlmConfigFromEnv();
      if (!hasCredentials(config)) {
        return runFallbackTurn(input);
      }
      try {
        return await withTimeout(runLlmTurn(input, deps), config.timeoutMs);
      } catch {
        // Provider error, timeout, or malformed tool output: fall back to
        // the fixed flow rather than surfacing a 503 to the user
        // (conversation-design.md §8 — never log the underlying cause here,
        // it may contain prompt/user-answer content).
        return runFallbackTurn(input);
      }
    },
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("discovery agent turn timed out")), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("discovery agent turn failed"));
      },
    );
  });
}

async function runLlmTurn(input: DiscoveryAgentInput, deps: DiscoveryAgentDeps): Promise<DiscoveryAgentOutcome> {
  const config = resolveLlmConfigFromEnv();
  const model = await loadChatModel(config);

  const state = createDiscoveryToolState();
  const ownTools = (await toLangChainTools(new DiscoveryTools(state))) as readonly StructuredToolInterface[];

  const mcpTools = await createLangChainTools(JobMcpServer, {
    resolver: { resolve: () => new JobMcpServer(deps.jobQueryPort) },
  });
  // conversation-design.md §5: only count_jobs/list_taxonomy are exposed to
  // the discovery agent — search_jobs/get_job stay MCP-only.
  const allowedMcpTools = mcpTools.filter(
    (tool) => tool.name === "count_jobs" || tool.name === "list_taxonomy",
  );

  const agent = createAgent({
    model,
    tools: [...ownTools, ...allowedMcpTools],
    systemPrompt: buildSystemPrompt(input),
  });

  await agent.invoke({ messages: [...buildMessages(input)] });

  if (state.committed !== null) {
    const parsed = searchCriteriaSchema.safeParse(state.committed.criteria);
    const criteria = parsed.success
      ? parsed.data
      : mergeCriteriaPatch(criteriaFromGoalInput(input.goalInput), {
          ...input.criteriaDraft,
          ...state.recordedPatch,
        });
    const filledSlots = [...new Set([...input.filledSlots, ...state.recordedSlots])];
    return {
      kind: "criteria_ready",
      criteria,
      sources: input.criteriaSources,
      rationale: state.committed.rationale,
      unfilledSlots: DISCOVERY_SLOTS.filter((slot) => !filledSlots.includes(slot)),
      fallback: false,
    };
  }

  if (state.askedQuestion !== null) {
    const filledSlots = [...new Set([...input.filledSlots, ...state.recordedSlots])];
    return {
      kind: "turn",
      turn: {
        index: input.turnIndex + 1,
        slot: state.askedQuestion.slot,
        question: state.askedQuestion.question,
        choices: state.askedQuestion.choices,
        allowsFreeText: state.askedQuestion.allowsFreeText,
      },
      criteriaDraft: { ...input.criteriaDraft, ...state.recordedPatch },
      criteriaSources: input.criteriaSources,
      filledSlots,
      fallback: false,
    };
  }

  throw new Error("discovery agent did not call ask_question or commit_criteria");
}

function buildMessages(
  input: DiscoveryAgentInput,
): readonly { readonly role: "user" | "assistant"; readonly content: string }[] {
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const turn of input.history) {
    messages.push({ role: "assistant", content: turn.question });
    messages.push({ role: "user", content: turn.answer });
  }
  messages.push({
    role: "user",
    content: input.latestAnswer !== null ? input.latestAnswer.text : "대화를 시작해 주세요.",
  });
  return messages;
}
