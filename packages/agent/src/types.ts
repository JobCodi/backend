import type { CriteriaOrigin, CriteriaPatch, GoalInput, SearchCriteria } from "@jobcodi/contracts";

/** conversation-design.md §2 — five slots, order chosen turn-by-turn. */
export const DISCOVERY_SLOTS = [
  "role_detail",
  "skills",
  "company_character",
  "dealbreakers",
  "priorities",
] as const;

export type DiscoverySlot = (typeof DISCOVERY_SLOTS)[number];

export const MAX_TURNS = 5;

export interface TurnChoice {
  readonly value: string;
  readonly label: string;
}

export interface DiscoveryTurn {
  readonly index: number;
  readonly slot: DiscoverySlot;
  readonly question: string;
  readonly choices: readonly TurnChoice[];
  readonly allowsFreeText: boolean;
}

/** One previously-answered turn, as the caller (apps/api) persists it. */
export interface DiscoveryHistoryEntry {
  readonly index: number;
  readonly slot: DiscoverySlot;
  readonly question: string;
  readonly answer: string;
}

/** The answer being submitted for the current turn, if any. */
export interface DiscoveryAnswer {
  readonly slot: DiscoverySlot;
  readonly text: string;
  readonly choiceValue: string | null;
}

export interface DiscoveryAgentInput {
  readonly goalInput: GoalInput;
  /** Number of turns already completed (0 before the first question is asked). */
  readonly turnIndex: number;
  readonly filledSlots: readonly DiscoverySlot[];
  /** Accumulated patch fragments from all prior turns. */
  readonly criteriaDraft: CriteriaPatch;
  /** Per-field origin tracking, accumulated across turns (data-model.md `search_criteria.sources`). */
  readonly criteriaSources: Readonly<Record<string, CriteriaOrigin>>;
  readonly history: readonly DiscoveryHistoryEntry[];
  /** The answer to incorporate this call, or null when asking the very first question. */
  readonly latestAnswer: DiscoveryAnswer | null;
  /** Server-enforced hard limit (conversation-design.md §4) — true once turnIndex >= MAX_TURNS. */
  readonly mustCommit: boolean;
}

export interface DiscoveryTurnOutcome {
  readonly kind: "turn";
  readonly turn: DiscoveryTurn;
  readonly criteriaDraft: CriteriaPatch;
  readonly criteriaSources: Readonly<Record<string, CriteriaOrigin>>;
  readonly filledSlots: readonly DiscoverySlot[];
  readonly fallback: boolean;
}

export interface DiscoveryCommitOutcome {
  readonly kind: "criteria_ready";
  readonly criteria: SearchCriteria;
  readonly sources: Readonly<Record<string, CriteriaOrigin>>;
  readonly rationale: string;
  readonly unfilledSlots: readonly DiscoverySlot[];
  readonly fallback: boolean;
}

export type DiscoveryAgentOutcome = DiscoveryTurnOutcome | DiscoveryCommitOutcome;
