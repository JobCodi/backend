import { criteriaFromGoalInput, mergeCriteriaPatch, searchCriteriaSchema } from "../contracts/index.js";
import type { JobQueryPort } from "../job-mcp/index.js";
import { runFallbackTurn } from "./fallback.js";
import { hasCredentials, loadChatModel, resolveLlmConfigFromEnv } from "./llm-provider.js";
import { buildSessionContextMessage } from "./prompts.js";
import { buildDiscoveryAgent, createDiscoveryToolState } from "./tools.js";
import { DISCOVERY_SLOTS, type DiscoveryAgentInput, type DiscoveryAgentOutcome } from "./types.js";

export interface DiscoveryAgentDeps {
  readonly jobQueryPort: JobQueryPort;
}

export interface DiscoveryAgentHandle {
  runTurn(input: DiscoveryAgentInput): Promise<DiscoveryAgentOutcome>;
}

interface InvokableAgent {
  invoke(input: {
    readonly messages: readonly { readonly role: "user" | "assistant"; readonly content: string }[];
  }): Promise<unknown>;
}

/**
 * Creates the discovery-interview orchestrator used by DiscoveryService.
 *
 * LLM path construction is decorator-based only:
 *   buildDiscoveryAgent({ model, state, jobQueryPort })
 * which is TypeChain `buildAgent(new DiscoveryAgent(...), { model })`.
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

  const agent = await buildDiscoveryAgent({
    model,
    state,
    jobQueryPort: deps.jobQueryPort,
  });
  if (!isInvokableAgent(agent)) {
    throw new TypeError("TypeChain buildAgent did not return an invokable agent");
  }

  await agent.invoke({ messages: [...buildMessages(input)] });
  return outcomeFromState(input, state);
}

function outcomeFromState(
  input: DiscoveryAgentInput,
  state: ReturnType<typeof createDiscoveryToolState>,
): DiscoveryAgentOutcome {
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
  const messages: { role: "user" | "assistant"; content: string }[] = [
    { role: "user", content: buildSessionContextMessage(input) },
  ];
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
