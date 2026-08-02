import { rolesOfFamily, roleEntry, type JobFamilyCode } from "../../contracts/src/index.js";
import { DISCOVERY_SLOTS, type DiscoverySlot, type TurnChoice } from "./types.js";

/**
 * Fixed question/choice text for the fallback interview, following
 * conversation-design.md §2's example prompts. `role_detail` and `skills`
 * are generated per `jobFamily` so every job family (not just DEV) gets a
 * sensible set of choices.
 */

const UNSURE_CHOICE: TurnChoice = { value: "__unsure__", label: "아직 모르겠어요" };

const SKILL_CHOICES_BY_FAMILY: Readonly<Record<JobFamilyCode, readonly string[]>> = {
  DEV: ["Java/Spring", "Python/Django", "Node.js", "Go", "Kotlin"],
  PM: ["Jira/Confluence", "SQL", "Figma", "GA(Google Analytics)", "Notion"],
  DESIGN: ["Figma", "Photoshop", "Illustrator", "Sketch", "After Effects"],
  MARKETING: ["GA(Google Analytics)", "메타 광고관리자", "SQL", "Notion", "Canva"],
  SALES: ["CRM 툴", "엑셀/스프레드시트", "PPT", "고객관리", "협상"],
  DATA: ["SQL", "Python", "Tableau", "엑셀", "BigQuery"],
  CORPORATE: ["엑셀", "ERP", "노무관리", "회계프로그램", "PPT"],
  MANUFACTURING: ["CAD", "품질관리(SPC)", "공정관리", "엑셀", "ERP"],
};

export function roleDetailQuestion(jobFamily: JobFamilyCode): {
  readonly question: string;
  readonly choices: readonly TurnChoice[];
} {
  const roles = rolesOfFamily(jobFamily).slice(0, 5);
  const choices: TurnChoice[] = roles.map((code) => ({
    value: code,
    label: roleEntry(code)?.label ?? code,
  }));
  choices.push(UNSURE_CHOICE);
  return {
    question: "이 직군 안에서도 결이 꽤 다른데요, 어떤 쪽에 가장 끌리세요?",
    choices,
  };
}

export function skillsQuestion(jobFamily: JobFamilyCode): {
  readonly question: string;
  readonly choices: readonly TurnChoice[];
} {
  const skills = SKILL_CHOICES_BY_FAMILY[jobFamily];
  return {
    question: "지금 다룰 수 있거나 공부 중인 기술·툴을 알려주세요. 공고 검색 키워드로 바로 씁니다.",
    choices: skills.map((label) => ({ value: label, label })),
  };
}

export const COMPANY_CHARACTER_QUESTION = {
  question: "회사 분위기 쪽에서 더 중요하게 보는 게 있을까요?",
  choices: [
    { value: "STABLE", label: "안정적인 조직" },
    { value: "FAST_GROWING", label: "빠르게 크는 곳" },
    { value: "REMOTE_FRIENDLY", label: "재택·하이브리드 가능" },
    { value: "MENTORED_TEAM", label: "사수가 있는 팀" },
    { value: "NONE", label: "특별히 없음" },
  ],
} as const;

export const DEALBREAKERS_QUESTION = {
  question: "반대로, 이건 있으면 아예 안 볼 것 같은 조건이 있나요?",
  choices: [
    { value: "SHIFT_WORK", label: "교대·야간 근무" },
    { value: "DISPATCH", label: "파견·도급" },
    { value: "CONTRACT", label: "계약직" },
    { value: "NON_METRO", label: "지방 근무" },
    { value: "NONE", label: "없어요" },
  ],
} as const;

export const PRIORITIES_QUESTION = {
  question: "마지막입니다. 공고를 정렬할 때 뭘 제일 위로 올릴까요?",
  choices: [
    { value: "TECH_FIT", label: "기술 스택이 맞는 곳" },
    { value: "ENTRY_LEVEL", label: "신입을 명시한 곳" },
    { value: "NEARBY", label: "집에서 가까운 곳" },
    { value: "HIGH_SALARY", label: "연봉이 높은 곳" },
  ],
} as const;

/** Fixed turn order for the fallback flow (conversation-design.md §2 lists this order). */
export const FALLBACK_SLOT_ORDER: readonly DiscoverySlot[] = DISCOVERY_SLOTS;

export function slotForTurnIndex(turnIndex1Based: number): DiscoverySlot {
  const slot = FALLBACK_SLOT_ORDER[turnIndex1Based - 1];
  if (slot === undefined) {
    throw new RangeError(`No discovery slot defined for turn ${turnIndex1Based}.`);
  }
  return slot;
}
