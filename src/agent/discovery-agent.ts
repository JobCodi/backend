import { Agent, buildAgent } from "@theorvane/type-chain/legacy";
import { criteriaFromGoalInput, mergeCriteriaPatch, searchCriteriaSchema } from "../contracts/index.js";
import type { JobQueryPort } from "../job-mcp/index.js";
import { runFallbackTurn } from "./fallback.js";
import { hasCredentials, loadChatModel, resolveLlmConfigFromEnv } from "./llm-provider.js";
import { buildSystemPrompt } from "./prompts.js";
import { createDiscoveryToolState, DiscoveryAgent } from "./tools.js";
import { DISCOVERY_SLOTS, type DiscoveryAgentInput, type DiscoveryAgentOutcome } from "./types.js";

export interface DiscoveryAgentDeps {
  readonly jobQueryPort: JobQueryPort;
}

export interface DiscoveryAgentHandle {
  runTurn(input: DiscoveryAgentInput): Promise<DiscoveryAgentOutcome>;
}

interface InvokableAgent {
  invoke(input: { readonly messages: readonly { readonly role: "user" | "assistant"; readonly content: string }[] }): Promise<unknown>;
}

/**
 * Creates the discovery-interview orchestrator that root `src`'s
 * `DiscoveryService` calls once per turn.
 *
 * Every call first checks for LLM credentials (`hasCredentials`) — a
 * config-only, network-free check. Without credentials it goes straight to
 * `runFallbackTurn()`. With credentials, it builds a TypeChain legacy
 * `@Agent` via `buildAgent()` and falls back on any error or timeout past
 * `AI_TIMEOUT_MS`.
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
        // the fixed flow rather than surfacing a 503 to the user.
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
  // Per-turn system prompt (session state + mustCommit) is applied through
  // TypeChain @Agent metadata on a thin subclass so buildAgent stays the
  // only LangChain composition path.
  class TurnDiscoveryAgent extends DiscoveryAgent {}
  Agent({ systemPrompt: buildSystemPrompt(input) })(TurnDiscoveryAgent);

  const agent = await buildAgent(new TurnDiscoveryAgent(state, deps.jobQueryPort), { model });
  if (!isInvokableAgent(agent)) {
    throw new TypeError("TypeChain buildAgent did not return an invokable agent");
  }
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

function isInvokableAgent(value: unknown): value is InvokableAgent {
  return typeof value === "object" && value !== null && "invoke" in value && typeof value.invoke === "function";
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
