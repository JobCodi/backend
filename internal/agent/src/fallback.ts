import {
  MAX_FREE_TEXT_LENGTH,
  MAX_KEYWORDS,
  MAX_TECH_STACK,
  criteriaFromGoalInput,
  mergeCriteriaPatch,
  roleCodeSchema,
  type CompanySize,
  type CriteriaOrigin,
  type CriteriaPatch,
  type CriteriaWeights,
  type EmploymentType,
  type GoalInput,
  type RegionCode,
  type RoleCode,
} from "../../contracts/src/index.js";
import {
  COMPANY_CHARACTER_QUESTION,
  DEALBREAKERS_QUESTION,
  PRIORITIES_QUESTION,
  roleDetailQuestion,
  skillsQuestion,
  slotForTurnIndex,
} from "./slots.js";
import {
  DISCOVERY_SLOTS,
  MAX_TURNS,
  type DiscoveryAgentInput,
  type DiscoveryAgentOutcome,
  type DiscoveryAnswer,
  type DiscoverySlot,
  type DiscoveryTurn,
} from "./types.js";

/**
 * Fully-functional fixed-question conversation flow.
 *
 * This is what actually runs whenever the real LLM is unavailable —
 * missing credentials, a provider error, or a timeout past `AI_TIMEOUT_MS`
 * (see `discovery-agent.ts`). It never calls a model and never throws for
 * a missing API key, so it is the path exercised in this environment.
 *
 * Design choice: unlike the LLM-driven agent, this flow does not attempt
 * early commit via a `count_jobs` feedback loop (conversation-design.md §3
 * describes that as agent behavior). It always walks the fixed 5-slot order
 * and force-commits after turn 5, which conversation-design.md §4 requires
 * regardless of which path answered the turns ("턴 예산은 서버가 강제한다").
 */

function truncateFreeText(text: string): string {
  return text.trim().slice(0, MAX_FREE_TEXT_LENGTH);
}

function uniqueCapped(items: readonly string[], cap: number): string[] {
  return [...new Set(items.map((item) => item.trim()).filter((item) => item.length > 0))].slice(0, cap);
}

interface AnswerResult {
  readonly fragment: CriteriaPatch;
  readonly touchedFields: readonly string[];
  readonly wasDefault: boolean;
}

function applyRoleDetail(goalInput: GoalInput, draft: CriteriaPatch, answer: DiscoveryAnswer): AnswerResult {
  if (answer.choiceValue === "__unsure__" || answer.choiceValue === null) {
    if (answer.choiceValue === null && answer.text.trim().length > 0) {
      const keywords = uniqueCapped([...(draft.keywords ?? []), truncateFreeText(answer.text)], MAX_KEYWORDS);
      return { fragment: { keywords }, touchedFields: ["keywords"], wasDefault: false };
    }
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }

  const parsed = roleCodeSchema.safeParse(answer.choiceValue);
  if (!parsed.success) {
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }
  const roles = uniqueCapped([...(draft.roles ?? goalInput.roles), parsed.data], 10) as RoleCode[];
  return { fragment: { roles }, touchedFields: ["roles"], wasDefault: false };
}

function applySkills(draft: CriteriaPatch, answer: DiscoveryAnswer): AnswerResult {
  const raw = answer.choiceValue ?? answer.text;
  if (raw === null || raw.trim().length === 0) {
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }
  const tokens = raw
    .split(/[,/]/)
    .map((token) => truncateFreeText(token))
    .filter((token) => token.length > 0);
  const techStack = uniqueCapped([...(draft.techStack ?? []), ...tokens], MAX_TECH_STACK);
  return { fragment: { techStack }, touchedFields: ["techStack"], wasDefault: false };
}

function applyCompanyCharacter(goalInput: GoalInput, draft: CriteriaPatch, answer: DiscoveryAnswer): AnswerResult {
  const value = answer.choiceValue;
  if (value === "NONE" || value === null) {
    if (value === null && answer.text.trim().length > 0) {
      const keywords = uniqueCapped([...(draft.keywords ?? []), truncateFreeText(answer.text)], MAX_KEYWORDS);
      return { fragment: { keywords }, touchedFields: ["keywords"], wasDefault: false };
    }
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }

  const fragment: CriteriaPatch = {};
  const touched: string[] = [];
  if (value === "STABLE") {
    fragment.keywords = uniqueCapped([...(draft.keywords ?? []), "안정적인 조직"], MAX_KEYWORDS);
    touched.push("keywords");
  } else if (value === "FAST_GROWING") {
    fragment.keywords = uniqueCapped([...(draft.keywords ?? []), "빠르게 성장"], MAX_KEYWORDS);
    fragment.companySizes = uniqueCapped(
      [...(draft.companySizes ?? goalInput.companySizes), "STARTUP"],
      6,
    ) as CompanySize[];
    touched.push("keywords", "companySizes");
  } else if (value === "REMOTE_FRIENDLY") {
    fragment.keywords = uniqueCapped([...(draft.keywords ?? []), "재택·하이브리드"], MAX_KEYWORDS);
    fragment.regions = uniqueCapped(
      [...(draft.regions ?? goalInput.regions), "REMOTE"],
      18,
    ) as RegionCode[];
    touched.push("keywords", "regions");
  } else if (value === "MENTORED_TEAM") {
    fragment.keywords = uniqueCapped([...(draft.keywords ?? []), "사수가 있는 팀"], MAX_KEYWORDS);
    touched.push("keywords");
  }
  return { fragment, touchedFields: touched, wasDefault: touched.length === 0 };
}

function applyDealbreakers(goalInput: GoalInput, draft: CriteriaPatch, answer: DiscoveryAnswer): AnswerResult {
  const value = answer.choiceValue;
  if (value === "NONE" || value === null) {
    if (value === null && answer.text.trim().length > 0) {
      const excludeKeywords = uniqueCapped(
        [...(draft.excludeKeywords ?? []), truncateFreeText(answer.text)],
        MAX_KEYWORDS,
      );
      return { fragment: { excludeKeywords }, touchedFields: ["excludeKeywords"], wasDefault: false };
    }
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }

  const LABELS: Readonly<Record<string, string>> = {
    SHIFT_WORK: "교대근무",
    DISPATCH: "파견",
    CONTRACT: "계약직",
    NON_METRO: "지방 근무",
  };
  const label = LABELS[value];
  if (label === undefined) {
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }

  const fragment: CriteriaPatch = {
    excludeKeywords: uniqueCapped([...(draft.excludeKeywords ?? []), label], MAX_KEYWORDS),
  };
  const touched = ["excludeKeywords"];

  if (value === "CONTRACT") {
    const base = draft.employmentTypes ?? goalInput.employmentTypes;
    const withoutContract = base.filter((t): t is EmploymentType => t !== "CONTRACT");
    fragment.employmentTypes = withoutContract.length > 0 ? withoutContract : (["FULL_TIME"] as EmploymentType[]);
    touched.push("employmentTypes");
  }

  return { fragment, touchedFields: touched, wasDefault: false };
}

const PRIORITY_WEIGHTS: Readonly<Record<string, CriteriaWeights>> = {
  TECH_FIT: { techMatch: 40, roleMatch: 30, regionMatch: 15, freshness: 15 },
  ENTRY_LEVEL: { techMatch: 20, roleMatch: 40, regionMatch: 20, freshness: 20 },
  NEARBY: { techMatch: 20, roleMatch: 20, regionMatch: 40, freshness: 20 },
  // Salary isn't a scoring weight dimension (ingestion.md §8), so this
  // choice mainly signals intent; weights stay balanced.
  HIGH_SALARY: { techMatch: 25, roleMatch: 25, regionMatch: 20, freshness: 30 },
};

function applyPriorities(draft: CriteriaPatch, answer: DiscoveryAnswer): AnswerResult {
  const value = answer.choiceValue;
  const weights = value !== null ? PRIORITY_WEIGHTS[value] : undefined;
  if (weights === undefined) {
    return { fragment: {}, touchedFields: [], wasDefault: true };
  }
  return { fragment: { weights }, touchedFields: ["weights"], wasDefault: false };
}

function applyAnswer(
  slot: DiscoverySlot,
  goalInput: GoalInput,
  draft: CriteriaPatch,
  answer: DiscoveryAnswer,
): AnswerResult {
  switch (slot) {
    case "role_detail":
      return applyRoleDetail(goalInput, draft, answer);
    case "skills":
      return applySkills(draft, answer);
    case "company_character":
      return applyCompanyCharacter(goalInput, draft, answer);
    case "dealbreakers":
      return applyDealbreakers(goalInput, draft, answer);
    case "priorities":
      return applyPriorities(draft, answer);
  }
}

function buildTurn(index: number, slot: DiscoverySlot, goalInput: GoalInput): DiscoveryTurn {
  switch (slot) {
    case "role_detail": {
      const { question, choices } = roleDetailQuestion(goalInput.jobFamily);
      return { index, slot, question, choices, allowsFreeText: true };
    }
    case "skills": {
      const { question, choices } = skillsQuestion(goalInput.jobFamily);
      return { index, slot, question, choices, allowsFreeText: true };
    }
    case "company_character":
      return { index, slot, ...COMPANY_CHARACTER_QUESTION, allowsFreeText: true };
    case "dealbreakers":
      return { index, slot, ...DEALBREAKERS_QUESTION, allowsFreeText: true };
    case "priorities":
      return { index, slot, ...PRIORITIES_QUESTION, allowsFreeText: false };
  }
}

function mergePatchFragment(draft: CriteriaPatch, fragment: CriteriaPatch): CriteriaPatch {
  return { ...draft, ...fragment };
}

export function runFallbackTurn(input: DiscoveryAgentInput): DiscoveryAgentOutcome {
  let draft = input.criteriaDraft;
  let sources = { ...input.criteriaSources };
  const filledSlots = [...input.filledSlots];

  if (input.latestAnswer !== null) {
    const result = applyAnswer(input.latestAnswer.slot, input.goalInput, draft, input.latestAnswer);
    draft = mergePatchFragment(draft, result.fragment);
    if (!result.wasDefault) {
      if (!filledSlots.includes(input.latestAnswer.slot)) {
        filledSlots.push(input.latestAnswer.slot);
      }
      const origin: CriteriaOrigin = { origin: "turn", turnIndex: input.turnIndex };
      for (const field of result.touchedFields) {
        sources = { ...sources, [field]: origin };
      }
    }
  }

  const completedTurns = input.turnIndex;
  if (completedTurns >= MAX_TURNS || input.mustCommit) {
    const base = criteriaFromGoalInput(input.goalInput);
    const criteria = mergeCriteriaPatch(base, draft);
    const unfilledSlots = DISCOVERY_SLOTS.filter((slot) => !filledSlots.includes(slot));

    // Backfill sources for every field the patch never touched, so every
    // key in `SearchCriteria` has an origin entry.
    const fullSources: Record<string, CriteriaOrigin> = { ...sources };
    const formOriginFields: readonly (keyof typeof criteria)[] = [
      "companySizes",
      "jobFamily",
      "experienceLevel",
      "regions",
      "employmentTypes",
    ];
    for (const field of formOriginFields) {
      if (fullSources[field] === undefined) {
        fullSources[field] = { origin: "form" };
      }
    }
    for (const field of ["roles", "techStack", "keywords", "excludeKeywords", "salaryMin", "weights"]) {
      if (fullSources[field] === undefined) {
        fullSources[field] = { origin: "default" };
      }
    }

    return {
      kind: "criteria_ready",
      criteria,
      sources: fullSources,
      rationale:
        unfilledSlots.length === 0
          ? "5턴 대화에서 답변한 내용을 반영해 조건을 확정했습니다."
          : `일부 항목(${unfilledSlots.join(", ")})은 답변이 없어 기본값을 사용했습니다.`,
      unfilledSlots,
      fallback: true,
    };
  }

  const nextIndex = completedTurns + 1;
  const nextSlot = slotForTurnIndex(nextIndex);
  const turn = buildTurn(nextIndex, nextSlot, input.goalInput);

  return {
    kind: "turn",
    turn,
    criteriaDraft: draft,
    criteriaSources: sources,
    filledSlots,
    fallback: true,
  };
}
