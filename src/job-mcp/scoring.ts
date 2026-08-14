import {
  ADJACENT_REGIONS,
  familyOfRole,
  type ExperienceLevel,
  type JobPosting,
  type MatchReason,
  type ScoreBreakdown,
  type SearchCriteria,
} from "../contracts/index.js";

/**
 * Scoring formula per ingestion.md §8.
 *
 * Component scores are each 0-100 and combined with `criteria.weights`
 * (which sum to 100). Penalties are then subtracted regardless of weights.
 * A posting that collects two or more `excludeKeywords` matches is dropped
 * from the feed entirely (`scorePosting` returns `null`).
 *
 * Every returned score carries a non-empty `reasons` array — Rules.md §6
 * treats a score without reasons as a contract violation.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FRESHNESS_DECAY_DAYS = 30;
const EXPERIENCE_RANGES: Readonly<Record<Exclude<ExperienceLevel, "ANY">, readonly [number, number | null]>> = {
  ENTRY: [0, 0],
  YEAR_1: [0, 1],
  YEAR_2: [1, 2],
  YEAR_3: [2, 3],
  YEAR_4_TO_5: [3, 5],
  YEAR_6_TO_8: [5, 8],
  YEAR_9_PLUS: [8, null],
};

export interface ScoreResult {
  readonly score: number;
  readonly breakdown: ScoreBreakdown;
  readonly reasons: readonly MatchReason[];
}

type RequirementMatch = "match" | "mismatch" | "unspecified";

function experienceMatch(criteria: SearchCriteria, posting: JobPosting): RequirementMatch {
  if (criteria.experienceLevel === "ANY") {
    return "match";
  }
  if (posting.experienceRequirementKind === "ANY") {
    return "match";
  }
  if (posting.experienceRequirementKind === "UNSPECIFIED") {
    return "unspecified";
  }

  const [candidateMin, candidateMax] = EXPERIENCE_RANGES[criteria.experienceLevel];
  const postingMin = posting.experienceRequirementKind === "ENTRY" ? 0 : posting.minExperienceYears;
  const postingMax = posting.experienceRequirementKind === "ENTRY" ? 0 : posting.maxExperienceYears;
  if (postingMin === null && postingMax === null) {
    return "unspecified";
  }
  if ((postingMin !== null && candidateMax !== null && candidateMax < postingMin) ||
    (postingMax !== null && candidateMin > postingMax)) {
    return "mismatch";
  }
  return "match";
}

function workModeReason(criteria: SearchCriteria, posting: JobPosting): MatchReason | null {
  if (criteria.workModes.length === 0) {
    return null;
  }
  if (posting.workModes.length === 0) {
    return { kind: "caution", field: "workModes", text: "근무 방식이 공고에 명시되지 않았어요" };
  }
  if (posting.workModes.some((mode) => criteria.workModes.includes(mode))) {
    return { kind: "match", field: "workModes", text: "희망 근무 방식이 명시되어 있어요" };
  }
  return { kind: "gap", field: "workModes", text: "희망 근무 방식과 달라요" };
}

function techMatchScore(
  criteria: SearchCriteria,
  posting: JobPosting,
): { readonly score: number; readonly matched: readonly string[] } {
  if (criteria.techStack.length === 0) {
    return { score: 100, matched: [] };
  }
  const postingStackLower = new Set(posting.techStack.map((t) => t.toLowerCase()));
  const matched = criteria.techStack.filter((tech) => postingStackLower.has(tech.toLowerCase()));
  const score = Math.round((matched.length / criteria.techStack.length) * 100);
  return { score, matched };
}

function roleMatchScore(
  criteria: SearchCriteria,
  posting: JobPosting,
): { readonly score: number; readonly exact: boolean; readonly adjacent: boolean } {
  if (criteria.roles.length === 0) {
    return { score: 100, exact: false, adjacent: false };
  }
  const exact = posting.roles.some((role) => criteria.roles.includes(role));
  if (exact) {
    return { score: 100, exact: true, adjacent: false };
  }
  const criteriaFamilies = new Set(
    criteria.roles.map((role) => familyOfRole(role)).filter((f) => f !== null),
  );
  const adjacent =
    posting.jobFamily !== null && criteriaFamilies.has(posting.jobFamily) &&
    posting.roles.length > 0;
  if (adjacent) {
    return { score: 60, exact: false, adjacent: true };
  }
  return { score: 0, exact: false, adjacent: false };
}

function regionMatchScore(
  criteria: SearchCriteria,
  posting: JobPosting,
): { readonly score: number; readonly exact: boolean; readonly adjacent: boolean; readonly remote: boolean } {
  if (criteria.regions.length === 0) {
    return { score: 100, exact: false, adjacent: false, remote: false };
  }
  if (posting.regionCode === "REMOTE" || criteria.regions.includes("REMOTE")) {
    if (posting.regionCode === "REMOTE") {
      return { score: 100, exact: false, adjacent: false, remote: true };
    }
  }
  if (posting.regionCode !== null && criteria.regions.includes(posting.regionCode)) {
    return { score: 100, exact: true, adjacent: false, remote: false };
  }
  if (posting.regionCode !== null) {
    const adjacentToAny = criteria.regions.some((region) =>
      (ADJACENT_REGIONS[region] ?? []).includes(posting.regionCode as never),
    );
    if (adjacentToAny) {
      return { score: 60, exact: false, adjacent: true, remote: false };
    }
  }
  return { score: 0, exact: false, adjacent: false, remote: false };
}

function freshnessScore(posting: JobPosting): { readonly score: number; readonly days: number | null } {
  if (posting.postedAt === null) {
    return { score: 50, days: null };
  }
  const postedAt = new Date(posting.postedAt);
  if (Number.isNaN(postedAt.getTime())) {
    return { score: 50, days: null };
  }
  const days = Math.max(0, Math.floor((Date.now() - postedAt.getTime()) / MS_PER_DAY));
  const score = Math.max(0, Math.round(100 - (100 / FRESHNESS_DECAY_DAYS) * days));
  return { score, days };
}

export function scorePosting(criteria: SearchCriteria, posting: JobPosting): ScoreResult | null {
  const reasons: MatchReason[] = [];

  if (criteria.exclusionFlags.some((flag) => posting.exclusionFlags.includes(flag))) {
    return null;
  }

  const experience = experienceMatch(criteria, posting);
  const employmentMismatch =
    criteria.employmentTypes.length > 0 &&
    posting.employmentType !== null &&
    !criteria.employmentTypes.includes(posting.employmentType);
  if (!criteria.includeStretchJobs && (experience === "mismatch" || employmentMismatch)) {
    return null;
  }

  const tech = techMatchScore(criteria, posting);
  const role = roleMatchScore(criteria, posting);
  const region = regionMatchScore(criteria, posting);
  const fresh = freshnessScore(posting);

  const weighted =
    (tech.score * criteria.weights.techMatch) / 100 +
    (role.score * criteria.weights.roleMatch) / 100 +
    (region.score * criteria.weights.regionMatch) / 100 +
    (fresh.score * criteria.weights.freshness) / 100;

  let penalty = 0;

  // excludeKeywords: 1 match -> -25 (caution); 2+ matches -> drop from feed.
  const haystack = [posting.title, ...posting.techStack, ...(posting.regionDetail ? [posting.regionDetail] : [])]
    .join(" ")
    .toLowerCase();
  const excludeMatches = criteria.excludeKeywords.filter((keyword) =>
    haystack.includes(keyword.toLowerCase()),
  );
  if (excludeMatches.length >= 2) {
    return null;
  }
  if (excludeMatches.length === 1) {
    penalty += 25;
    reasons.push({
      kind: "caution",
      field: "excludeKeywords",
      text: `제외 조건 '${excludeMatches[0]}' 관련 언급이 있어 확인이 필요합니다`,
    });
  } else if (criteria.excludeKeywords.length > 0) {
    reasons.push({
      kind: "caution",
      field: "excludeKeywords",
      text: `제외 조건 '${criteria.excludeKeywords[0]}' 관련 언급이 없어 확인이 필요합니다`,
    });
  }

  if (employmentMismatch) {
    penalty += 30;
    reasons.push({
      kind: "gap",
      field: "employmentTypes",
      text: "희망 고용형태와 일치하지 않습니다",
    });
  } else if (criteria.employmentTypes.length > 0 && posting.employmentType === null) {
    reasons.push({
      kind: "caution",
      field: "employmentTypes",
      text: "고용 형태가 공고에 명시되지 않았어요",
    });
  }

  if (experience === "mismatch") {
    penalty += 40;
    reasons.push({
      kind: "gap",
      field: "experienceLevel",
      text: "요구 경력이 희망 범위와 달라요",
    });
  } else if (criteria.experienceLevel !== "ANY" && experience === "unspecified") {
    reasons.push({ kind: "caution", field: "experienceLevel", text: "경력 요건이 공고에 명시되지 않았어요" });
  }

  if (
    criteria.companySizes.length > 0 &&
    posting.companySize !== null &&
    !criteria.companySizes.includes(posting.companySize)
  ) {
    penalty += 20;
    reasons.push({
      kind: "gap",
      field: "companySizes",
      text: "희망 기업 규모와 일치하지 않습니다",
    });
  }

  if (posting.closesAt !== null) {
    const closesAt = new Date(posting.closesAt);
    if (!Number.isNaN(closesAt.getTime())) {
      const daysUntilClose = (closesAt.getTime() - Date.now()) / MS_PER_DAY;
      if (daysUntilClose <= 1) {
        penalty += 10;
        reasons.push({ kind: "caution", field: "closesAt", text: "마감이 임박했습니다 (D-1 이내)" });
      }
    }
  }

  // Positive reasons.
  if (tech.matched.length > 0) {
    reasons.push({
      kind: "match",
      field: "techStack",
      text: `기술 스택 ${tech.matched.length}개 일치 (${tech.matched.join(", ")})`,
    });
  } else if (criteria.techStack.length > 0) {
    reasons.push({
      kind: "gap",
      field: "techStack",
      text: "희망 기술 스택과 일치하는 항목이 없습니다",
    });
  }

  if (role.exact) {
    reasons.push({ kind: "match", field: "roles", text: "희망 직무와 정확히 일치합니다" });
  } else if (role.adjacent) {
    reasons.push({ kind: "caution", field: "roles", text: "같은 직군 내 인접 직무입니다" });
  }

  if (region.exact) {
    reasons.push({
      kind: "match",
      field: "regions",
      text: `희망 지역 일치${posting.regionDetail ? ` (${posting.regionDetail})` : ""}`,
    });
  } else if (region.remote) {
    reasons.push({ kind: "match", field: "regions", text: "원격 근무 가능" });
  } else if (region.adjacent) {
    reasons.push({ kind: "caution", field: "regions", text: "희망 지역과 인접한 광역권입니다" });
  }

  if (criteria.experienceLevel !== "ANY" && experience === "match") {
    reasons.push({ kind: "match", field: "experienceLevel", text: "희망 경력 범위에 맞는 공고예요" });
  }

  const workMode = workModeReason(criteria, posting);
  if (workMode !== null) {
    reasons.push(workMode);
  }

  if (fresh.days !== null) {
    reasons.push({
      kind: fresh.days <= 7 ? "match" : "caution",
      field: "postedAt",
      text: fresh.days === 0 ? "오늘 등록된 공고입니다" : `등록 ${fresh.days}일 전`,
    });
  } else {
    reasons.push({ kind: "caution", field: "postedAt", text: "등록일 정보가 없습니다" });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(weighted - penalty)));

  return {
    score: finalScore,
    breakdown: {
      techMatch: tech.score,
      roleMatch: role.score,
      regionMatch: region.score,
      freshness: fresh.score,
      penalty,
    },
    reasons,
  };
}
