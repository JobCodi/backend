import { z } from "zod";
import {
  companySizeSchema,
  employmentTypeSchema,
  exclusionFlagSchema,
  experienceLevelSchema,
  regionCodeSchema,
  targetStartAtSchema,
  workModeSchema,
  workScheduleFlagSchema,
} from "./enums.js";
import { isRoleInFamily, jobFamilySchema, roleCodeSchema, rolesOfFamily } from "./taxonomy.js";

/** 자유 텍스트 필드의 상한. LLM이 조건을 무한정 늘리지 못하게 막는다. */
export const MAX_TECH_STACK = 15;
export const MAX_KEYWORDS = 10;
export const MAX_FREE_TEXT_LENGTH = 32;

const freeTextSchema = z.string().trim().min(1).max(MAX_FREE_TEXT_LENGTH);
export const CRAWL_SOURCE_IDS = ["work24", "saramin", "jobkorea", "jasoseol"] as const;
export const crawlSourceIdSchema = z.enum(CRAWL_SOURCE_IDS);

/** 1단계 목표 입력 폼. */
export const goalInputSchema = z
  .object({
    companySizes: z.array(companySizeSchema).min(1).max(6),
    jobFamily: jobFamilySchema,
    roles: z.array(roleCodeSchema).max(10).default([]),
    experienceLevel: experienceLevelSchema,
    regions: z.array(regionCodeSchema).max(18).default([]),
    employmentTypes: z.array(employmentTypeSchema).max(4).default([]),
    targetStartAt: targetStartAtSchema.nullable().default(null),
    workModes: z.array(workModeSchema).max(3).default([]),
    workScheduleFlags: z.array(workScheduleFlagSchema).max(3).default([]),
    exclusionFlags: z.array(exclusionFlagSchema).max(4).default([]),
    includeStretchJobs: z.boolean().default(false),
    /** Empty is retained for pre-migration profiles and means all enabled sources. */
    selectedCrawlSites: z.array(crawlSourceIdSchema).min(1).max(CRAWL_SOURCE_IDS.length).optional(),
  })
  .superRefine((value, ctx) => {
    for (const role of value.roles) {
      if (!isRoleInFamily(role, value.jobFamily)) {
        ctx.addIssue({
          code: "custom",
          path: ["roles"],
          message: `역할 ${role}은(는) 직군 ${value.jobFamily}에 속하지 않습니다.`,
        });
      }
    }
  });

export type GoalInput = z.infer<typeof goalInputSchema>;

/** 정렬 가중치. 합이 100이어야 한다. */
export const criteriaWeightsSchema = z
  .object({
    techMatch: z.number().int().min(0).max(100),
    roleMatch: z.number().int().min(0).max(100),
    regionMatch: z.number().int().min(0).max(100),
    freshness: z.number().int().min(0).max(100),
  })
  .refine(
    (weights) =>
      weights.techMatch + weights.roleMatch + weights.regionMatch + weights.freshness === 100,
    { message: "가중치의 합은 100이어야 합니다." },
  );

export type CriteriaWeights = z.infer<typeof criteriaWeightsSchema>;

export const DEFAULT_WEIGHTS: CriteriaWeights = {
  techMatch: 30,
  roleMatch: 30,
  regionMatch: 20,
  freshness: 20,
};

/** 확정된 검색 조건. 수집 어댑터가 실제로 질의하는 형태다. */
export const searchCriteriaSchema = z
  .object({
    companySizes: z.array(companySizeSchema).min(1).max(6),
    jobFamily: jobFamilySchema,
    roles: z.array(roleCodeSchema).max(10),
    experienceLevel: experienceLevelSchema,
    regions: z.array(regionCodeSchema).max(18),
    employmentTypes: z.array(employmentTypeSchema).max(4),
    workModes: z.array(workModeSchema).max(3).default([]),
    workScheduleFlags: z.array(workScheduleFlagSchema).max(3).default([]),
    exclusionFlags: z.array(exclusionFlagSchema).max(4).default([]),
    includeStretchJobs: z.boolean().default(false),
    techStack: z.array(freeTextSchema).max(MAX_TECH_STACK),
    keywords: z.array(freeTextSchema).max(MAX_KEYWORDS),
    excludeKeywords: z.array(freeTextSchema).max(MAX_KEYWORDS),
    salaryMin: z.number().int().min(0).max(1_000_000_000).nullable(),
    weights: criteriaWeightsSchema,
    selectedCrawlSites: z.array(crawlSourceIdSchema).max(CRAWL_SOURCE_IDS.length).optional(),
  })
  .superRefine((value, ctx) => {
    for (const role of value.roles) {
      if (!isRoleInFamily(role, value.jobFamily)) {
        ctx.addIssue({
          code: "custom",
          path: ["roles"],
          message: `역할 ${role}은(는) 직군 ${value.jobFamily}에 속하지 않습니다.`,
        });
      }
    }
  });

export type SearchCriteria = z.infer<typeof searchCriteriaSchema>;

/**
 * 대화 중 누적되는 조건 조각. 모든 필드가 선택적이다.
 * 에이전트의 `record_answer` 툴이 이 형태로 반환한다.
 */
export const criteriaPatchSchema = z.object({
  roles: z.array(roleCodeSchema).max(10).optional(),
  companySizes: z.array(companySizeSchema).max(6).optional(),
  regions: z.array(regionCodeSchema).max(18).optional(),
  employmentTypes: z.array(employmentTypeSchema).max(4).optional(),
  workModes: z.array(workModeSchema).max(3).optional(),
  workScheduleFlags: z.array(workScheduleFlagSchema).max(3).optional(),
  exclusionFlags: z.array(exclusionFlagSchema).max(4).optional(),
  includeStretchJobs: z.boolean().optional(),
  techStack: z.array(freeTextSchema).max(MAX_TECH_STACK).optional(),
  keywords: z.array(freeTextSchema).max(MAX_KEYWORDS).optional(),
  excludeKeywords: z.array(freeTextSchema).max(MAX_KEYWORDS).optional(),
  salaryMin: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  weights: criteriaWeightsSchema.optional(),
});

export type CriteriaPatch = z.infer<typeof criteriaPatchSchema>;

/** 조건 필드가 어디서 왔는지. 사용자에게 출처를 보여준다 (screens.md). */
export const criteriaOriginSchema = z.discriminatedUnion("origin", [
  z.object({ origin: z.literal("form") }),
  z.object({ origin: z.literal("turn"), turnIndex: z.number().int().min(1).max(5) }),
  z.object({ origin: z.literal("default") }),
  z.object({ origin: z.literal("manual") }),
]);

export type CriteriaOrigin = z.infer<typeof criteriaOriginSchema>;

export const criteriaSourcesSchema = z.record(z.string(), criteriaOriginSchema);
export type CriteriaSources = z.infer<typeof criteriaSourcesSchema>;

/**
 * 목표 입력을 조건 초안으로 승격한다.
 * 대화가 완전히 실패해도 이 값만으로 검색이 가능해야 한다.
 */
export function criteriaFromGoalInput(goal: GoalInput): SearchCriteria {
  return {
    companySizes: goal.companySizes,
    jobFamily: goal.jobFamily,
    roles: goal.roles.length > 0 ? goal.roles : [...rolesOfFamily(goal.jobFamily)],
    experienceLevel: goal.experienceLevel,
    regions: goal.regions,
    employmentTypes: goal.employmentTypes,
    workModes: goal.workModes,
    workScheduleFlags: goal.workScheduleFlags,
    exclusionFlags: goal.exclusionFlags,
    includeStretchJobs: goal.includeStretchJobs,
    techStack: [],
    keywords: [],
    excludeKeywords: [],
    salaryMin: null,
    weights: DEFAULT_WEIGHTS,
    selectedCrawlSites: goal.selectedCrawlSites ?? [],
  };
}

/**
 * 조건 조각을 병합한다. 배열은 병합이 아니라 **교체**다.
 *
 * 병합으로 하면 대화가 진행될수록 조건이 단조 증가해서, 사용자가 마음을
 * 바꿔 좁히려 해도 좁혀지지 않는다.
 */
export function mergeCriteriaPatch(base: SearchCriteria, patch: CriteriaPatch): SearchCriteria {
  return {
    ...base,
    ...(patch.roles !== undefined ? { roles: patch.roles } : {}),
    ...(patch.companySizes !== undefined && patch.companySizes.length > 0
      ? { companySizes: patch.companySizes }
      : {}),
    ...(patch.regions !== undefined ? { regions: patch.regions } : {}),
    ...(patch.employmentTypes !== undefined ? { employmentTypes: patch.employmentTypes } : {}),
    ...(patch.workModes !== undefined ? { workModes: patch.workModes } : {}),
    ...(patch.workScheduleFlags !== undefined ? { workScheduleFlags: patch.workScheduleFlags } : {}),
    ...(patch.exclusionFlags !== undefined ? { exclusionFlags: patch.exclusionFlags } : {}),
    ...(patch.includeStretchJobs !== undefined ? { includeStretchJobs: patch.includeStretchJobs } : {}),
    ...(patch.techStack !== undefined ? { techStack: patch.techStack } : {}),
    ...(patch.keywords !== undefined ? { keywords: patch.keywords } : {}),
    ...(patch.excludeKeywords !== undefined ? { excludeKeywords: patch.excludeKeywords } : {}),
    ...(patch.salaryMin !== undefined ? { salaryMin: patch.salaryMin } : {}),
    ...(patch.weights !== undefined ? { weights: patch.weights } : {}),
  };
}
