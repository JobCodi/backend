import { Tool } from "@theorvane/type-chain";
import { z } from "zod";
import { criteriaPatchSchema, searchCriteriaSchema, type CriteriaPatch, type SearchCriteria } from "../../contracts/src/index.js";
import { DISCOVERY_SLOTS, type DiscoverySlot, type TurnChoice } from "./types.js";

/**
 * TypeChain `@Tool()` declarations for the real-LLM discovery agent.
 *
 * `record_answer` / `commit_criteria` are exactly the two tools
 * conversation-design.md §5 assigns to `internal/agent`. `ask_question` is
 * an addition beyond the doc: the doc doesn't specify how the agent hands
 * back *structured* next-question data (question text + choice chips) that
 * the REST contract (`rest-api.md`) requires, so this tool gives the model
 * an explicit, schema-validated way to end a turn with a question instead
 * of us parsing free-form chat text. See the final report for this
 * deviation.
 *
 * Tool methods mutate a shared `DiscoveryToolState` passed in by the
 * caller — TypeChain has no runtime persistence of its own
 * (AGENTS.md "라이브러리" section), so state capture is this application's
 * responsibility.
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

export interface DiscoveryToolState {
  recordedPatch: CriteriaPatch;
  recordedSlots: DiscoverySlot[];
  askedQuestion: { slot: DiscoverySlot; question: string; choices: readonly TurnChoice[]; allowsFreeText: boolean } | null;
  committed: { criteria: SearchCriteria; rationale: string } | null;
}

export function createDiscoveryToolState(): DiscoveryToolState {
  return { recordedPatch: {}, recordedSlots: [], askedQuestion: null, committed: null };
}

export class DiscoveryTools {
  readonly #state: DiscoveryToolState;

  constructor(state: DiscoveryToolState) {
    this.#state = state;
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
}
