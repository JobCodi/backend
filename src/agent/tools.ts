import { Agent, Tool, buildAgent } from "@theorvane/type-chain/legacy";
import { z } from "zod";
import {
  criteriaPatchSchema,
  criteriaQuerySchema,
  searchCriteriaSchema,
  taxonomyKindSchema,
  type CriteriaPatch,
  type CriteriaQuery,
  type SearchCriteria,
  type TaxonomyKind,
} from "../contracts/index.js";
import type { JobQueryPort } from "../job-mcp/index.js";
import { DISCOVERY_AGENT_SYSTEM_PROMPT } from "./prompts.js";
import { DISCOVERY_SLOTS, type DiscoverySlot, type TurnChoice } from "./types.js";

/**
 * TypeChain legacy decorator agent for the real-LLM discovery interview.
 *
 * Creation path is intentionally one-liner at the call site:
 *   await buildAgent(new DiscoveryAgent(state, jobQueryPort), { model })
 *
 * Tool methods mutate a shared `DiscoveryToolState` because TypeChain has no
 * runtime persistence of its own.
 */
const recordAnswerInput = z.object({
  slot: z.enum(DISCOVERY_SLOTS),
  patch: criteriaPatchSchema,
});

const askQuestionInput = z.object({
  slot: z.enum(DISCOVERY_SLOTS),
  question: z.string().min(1).max(200),
  choices: z
    .array(z.object({ value: z.string().min(1).max(64), label: z.string().min(1).max(64) }))
    .max(6),
  allowsFreeText: z.boolean(),
});

const commitCriteriaInput = z.object({
  criteria: searchCriteriaSchema,
  rationale: z.string().min(1).max(500),
});

const listTaxonomyInput = z.object({ kind: taxonomyKindSchema });

export interface DiscoveryToolState {
  recordedPatch: CriteriaPatch;
  recordedSlots: DiscoverySlot[];
  askedQuestion: { slot: DiscoverySlot; question: string; choices: readonly TurnChoice[]; allowsFreeText: boolean } | null;
  committed: { criteria: SearchCriteria; rationale: string } | null;
}

export function createDiscoveryToolState(): DiscoveryToolState {
  return { recordedPatch: {}, recordedSlots: [], askedQuestion: null, committed: null };
}

export const DISCOVERY_AGENT_BASE_PROMPT = DISCOVERY_AGENT_SYSTEM_PROMPT;

@Agent({ systemPrompt: DISCOVERY_AGENT_SYSTEM_PROMPT })
export class DiscoveryAgent {
  readonly #state: DiscoveryToolState;
  readonly #jobQueryPort: JobQueryPort;

  constructor(state: DiscoveryToolState, jobQueryPort: JobQueryPort) {
    this.#state = state;
    this.#jobQueryPort = jobQueryPort;
  }

  @Tool({
    name: "record_answer",
    description: "이번 턴 답변에서 추출한 조건 조각을 기록한다.",
    schema: recordAnswerInput,
  })
  async record_answer(input: { readonly slot: DiscoverySlot; readonly patch: CriteriaPatch }) {
    this.#state.recordedPatch = { ...this.#state.recordedPatch, ...input.patch };
    if (!this.#state.recordedSlots.includes(input.slot)) {
      this.#state.recordedSlots.push(input.slot);
    }
    return { recorded: true };
  }

  @Tool({
    name: "ask_question",
    description: "다음 질문과 선택지를 구조화된 형태로 반환하며 이번 턴을 마친다.",
    schema: askQuestionInput,
  })
  async ask_question(input: {
    readonly slot: DiscoverySlot;
    readonly question: string;
    readonly choices: readonly TurnChoice[];
    readonly allowsFreeText: boolean;
  }) {
    this.#state.askedQuestion = input;
    return { asked: true };
  }

  @Tool({
    name: "commit_criteria",
    description: "조건을 확정한다. 이후 턴 진행을 중단한다.",
    schema: commitCriteriaInput,
  })
  async commit_criteria(input: { readonly criteria: SearchCriteria; readonly rationale: string }) {
    this.#state.committed = { criteria: input.criteria, rationale: input.rationale };
    return { committed: true };
  }

  @Tool({
    name: "count_jobs",
    description: "현재 조건(CriteriaQuery)에 맞는 예상 공고 수를 센다.",
    schema: criteriaQuerySchema,
  })
  async count_jobs(query: CriteriaQuery): Promise<{ readonly count: number }> {
    const count = await this.#jobQueryPort.count(query);
    return { count };
  }

  @Tool({
    name: "list_taxonomy",
    description: "유효한 직군·역할·기업규모·지역·고용형태·경력 taxonomy 코드를 조회한다.",
    schema: listTaxonomyInput,
  })
  async list_taxonomy({ kind }: { readonly kind: TaxonomyKind }) {
    const entries = await this.#jobQueryPort.taxonomy(kind);
    return { entries };
  }
}

export interface BuildDiscoveryAgentOptions {
  readonly model: unknown;
  readonly state: DiscoveryToolState;
  readonly jobQueryPort: JobQueryPort;
}

/**
 * Explicit decorator-based agent construction.
 * Uses only the `@Agent`/`@Tool` metadata on `DiscoveryAgent`.
 */
export async function buildDiscoveryAgent(options: BuildDiscoveryAgentOptions): Promise<unknown> {
  return buildAgent(new DiscoveryAgent(options.state, options.jobQueryPort), {
    model: options.model,
  });
}

/** @deprecated Prefer DiscoveryAgent. */
export { DiscoveryAgent as DiscoveryTools };
