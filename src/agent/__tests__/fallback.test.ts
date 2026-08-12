import { describe, expect, it } from "vitest";
import { searchCriteriaSchema, type GoalInput } from "../../contracts/index.js";
import { runFallbackTurn } from "../fallback.js";
import { MAX_TURNS, type DiscoveryAgentInput, type DiscoveryAnswer, type DiscoveryTurnOutcome } from "../types.js";

const goalInput: GoalInput = {
  companySizes: ["MID", "LARGE"],
  jobFamily: "DEV",
  roles: [],
  experienceLevel: "ENTRY",
  regions: ["SEOUL", "GYEONGGI"],
  employmentTypes: ["FULL_TIME"],
  targetStartAt: "WITHIN_3M",
  workModes: [],
  workScheduleFlags: [],
  exclusionFlags: [],
  includeStretchJobs: false,
};

function initialInput(): DiscoveryAgentInput {
  return {
    goalInput,
    turnIndex: 0,
    filledSlots: [],
    criteriaDraft: {},
    criteriaSources: {},
    history: [],
    latestAnswer: null,
    mustCommit: false,
  };
}

function answerTurn(
  input: DiscoveryAgentInput,
  turn: DiscoveryTurnOutcome,
  answer: DiscoveryAnswer,
): DiscoveryAgentInput {
  return {
    ...input,
    turnIndex: turn.turn.index,
    filledSlots: turn.filledSlots,
    criteriaDraft: turn.criteriaDraft,
    criteriaSources: turn.criteriaSources,
    history: [
      ...input.history,
      { index: turn.turn.index, slot: turn.turn.slot, question: turn.turn.question, answer: answer.text },
    ],
    latestAnswer: answer,
    mustCommit: turn.turn.index >= MAX_TURNS,
  };
}

describe("runFallbackTurn", () => {
  it("never needs a model — the very first call returns turn 1 with fallback: true", () => {
    const outcome = runFallbackTurn(initialInput());
    expect(outcome.kind).toBe("turn");
    if (outcome.kind !== "turn") throw new Error("expected a turn");
    expect(outcome.turn.index).toBe(1);
    expect(outcome.turn.slot).toBe("role_detail");
    expect(outcome.fallback).toBe(true);
    expect(outcome.turn.choices.length).toBeGreaterThan(0);
  });

  it("walks all 5 fixed turns in order and produces a schema-valid SearchCriteria on commit", () => {
    let input = initialInput();
    const turn1 = runFallbackTurn(input);
    if (turn1.kind !== "turn") throw new Error("expected turn 1");
    expect(turn1.turn.slot).toBe("role_detail");

    input = answerTurn(input, turn1, { slot: "role_detail", text: "서버·API", choiceValue: "BACKEND" });
    const turn2 = runFallbackTurn(input);
    if (turn2.kind !== "turn") throw new Error("expected turn 2");
    expect(turn2.turn.slot).toBe("skills");

    input = answerTurn(input, turn2, { slot: "skills", text: "Java/Spring", choiceValue: "Java/Spring" });
    const turn3 = runFallbackTurn(input);
    if (turn3.kind !== "turn") throw new Error("expected turn 3");
    expect(turn3.turn.slot).toBe("company_character");

    input = answerTurn(input, turn3, { slot: "company_character", text: "안정적인 조직", choiceValue: "STABLE" });
    const turn4 = runFallbackTurn(input);
    if (turn4.kind !== "turn") throw new Error("expected turn 4");
    expect(turn4.turn.slot).toBe("dealbreakers");

    input = answerTurn(input, turn4, { slot: "dealbreakers", text: "교대·야간 근무", choiceValue: "SHIFT_WORK" });
    const turn5 = runFallbackTurn(input);
    if (turn5.kind !== "turn") throw new Error("expected turn 5");
    expect(turn5.turn.slot).toBe("priorities");

    input = answerTurn(input, turn5, { slot: "priorities", text: "기술 스택이 맞는 곳", choiceValue: "TECH_FIT" });
    const final = runFallbackTurn(input);
    expect(final.kind).toBe("criteria_ready");
    if (final.kind !== "criteria_ready") throw new Error("expected criteria_ready");

    expect(() => searchCriteriaSchema.parse(final.criteria)).not.toThrow();
    expect(final.criteria.roles).toContain("BACKEND");
    expect(final.criteria.techStack).toContain("Java");
    expect(final.criteria.techStack).toContain("Spring");
    expect(final.criteria.excludeKeywords).toContain("교대근무");
    expect(final.criteria.weights).toEqual({ techMatch: 40, roleMatch: 30, regionMatch: 15, freshness: 15 });
    expect(final.unfilledSlots).toEqual([]);
    expect(final.fallback).toBe(true);
  });

  it("force-commits at turn 5 even when the answer is a no-op, and lists it as unfilled", () => {
    let input = initialInput();
    for (let i = 0; i < 4; i += 1) {
      const outcome = runFallbackTurn(input);
      if (outcome.kind !== "turn") throw new Error("expected a turn");
      input = answerTurn(input, outcome, { slot: outcome.turn.slot, text: "모르겠어요", choiceValue: "__unsure__" });
    }
    const turn5 = runFallbackTurn(input);
    if (turn5.kind !== "turn") throw new Error("expected turn 5");
    input = answerTurn(input, turn5, { slot: "priorities", text: "", choiceValue: null });

    const final = runFallbackTurn(input);
    expect(final.kind).toBe("criteria_ready");
    if (final.kind !== "criteria_ready") throw new Error("expected criteria_ready");
    expect(() => searchCriteriaSchema.parse(final.criteria)).not.toThrow();
    // role_detail's "__unsure__" doesn't set roles; base defaults from goalInput fill it via
    // criteriaFromGoalInput's rolesOfFamily fallback, so criteria stays schema-valid.
    expect(final.criteria.roles.length).toBeGreaterThan(0);
    expect(final.unfilledSlots.length).toBeGreaterThan(0);
  });

  it("respects mustCommit even before turn 5", () => {
    let input = initialInput();
    const turn1 = runFallbackTurn(input);
    if (turn1.kind !== "turn") throw new Error("expected turn 1");
    input = answerTurn(input, turn1, { slot: "role_detail", text: "서버·API", choiceValue: "BACKEND" });
    input = { ...input, mustCommit: true, turnIndex: 1 };

    const outcome = runFallbackTurn(input);
    expect(outcome.kind).toBe("criteria_ready");
  });

  it("accumulates free-text keywords across turns instead of overwriting them", () => {
    let input = initialInput();
    const turn1 = runFallbackTurn(input);
    if (turn1.kind !== "turn") throw new Error("expected turn 1");
    input = answerTurn(input, turn1, { slot: "role_detail", text: "핀테크 쪽 관심 있어요", choiceValue: null });

    const turn2 = runFallbackTurn(input);
    if (turn2.kind !== "turn") throw new Error("expected turn 2");
    input = answerTurn(input, turn2, { slot: "skills", text: "TypeScript", choiceValue: null });

    const turn3 = runFallbackTurn(input);
    if (turn3.kind !== "turn") throw new Error("expected turn 3");
    input = answerTurn(input, turn3, { slot: "company_character", text: "빠르게 크는 곳", choiceValue: "FAST_GROWING" });

    const turn4 = runFallbackTurn(input);
    if (turn4.kind !== "turn") throw new Error("expected turn 4");

    expect(turn4.criteriaDraft.keywords).toContain("핀테크 쪽 관심 있어요");
    expect(turn4.criteriaDraft.keywords).toContain("빠르게 성장");
    expect(turn4.criteriaDraft.techStack).toContain("TypeScript");
  });
});
