import { z } from "zod";
import {
  companySizeSchema,
  employmentTypeSchema,
  experienceLevelSchema,
  regionCodeSchema,
} from "./enums.js";
import type { SearchCriteria } from "./criteria.js";
import { jobFamilySchema, roleCodeSchema } from "./taxonomy.js";
import { feedPreferenceSchema } from "./job-preference.js";

/**
 * 공고 질의 조건.
 *
 * `SearchCriteria`와 달리 전 필드가 선택적이다. MCP 툴이 받는 입력이라
 * 대화 도중의 불완전한 조건으로도 건수를 셀 수 있어야 한다.
 */
export const criteriaQuerySchema = z.object({
  jobFamily: jobFamilySchema.nullish(),
  roles: z.array(roleCodeSchema).max(10).default([]),
  companySizes: z.array(companySizeSchema).max(6).default([]),
  regions: z.array(regionCodeSchema).max(18).default([]),
  employmentTypes: z.array(employmentTypeSchema).max(4).default([]),
  experienceLevel: experienceLevelSchema.nullish(),
  techStack: z.array(z.string().trim().min(1).max(32)).max(15).default([]),
  keywords: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  excludeKeywords: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  salaryMin: z.number().int().min(0).nullish(),
  selectedCrawlSites: z.array(z.string()).max(4).optional(),
});

export type CriteriaQuery = z.infer<typeof criteriaQuerySchema>;

export const FEED_SORTS = ["score", "recent", "deadline"] as const;
export const feedSortSchema = z.enum(FEED_SORTS);
export type FeedSort = z.infer<typeof feedSortSchema>;

export const MAX_PAGE_LIMIT = 50;
export const DEFAULT_PAGE_LIMIT = 20;

export const pageRequestSchema = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
  sort: feedSortSchema.default("score"),
  minScore: z.number().int().min(0).max(100).default(0),
  preference: feedPreferenceSchema.default("all"),
});

export type PageRequest = z.infer<typeof pageRequestSchema>;

/** 확정 조건을 질의 조건으로 낮춘다. 스코어링용 `weights`는 버린다. */
export function queryFromCriteria(criteria: SearchCriteria): CriteriaQuery {
  return {
    jobFamily: criteria.jobFamily,
    roles: [...criteria.roles],
    companySizes: [...criteria.companySizes],
    regions: [...criteria.regions],
    employmentTypes: [...criteria.employmentTypes],
    experienceLevel: criteria.experienceLevel,
    techStack: [...criteria.techStack],
    keywords: [...criteria.keywords],
    excludeKeywords: [...criteria.excludeKeywords],
    salaryMin: criteria.salaryMin,
    selectedCrawlSites: [...(criteria.selectedCrawlSites ?? [])],
  };
}

/**
 * 예상 공고 수 구간. 대화 에이전트가 다음 질문의 방향을 정할 때 쓴다
 * (conversation-design.md §3).
 */
export const COUNT_BAND_NARROW_MAX = 20;
export const COUNT_BAND_HEALTHY_MAX = 300;

export type CountBand = "too_narrow" | "healthy" | "too_broad";

export function countBand(total: number): CountBand {
  if (total <= COUNT_BAND_NARROW_MAX) {
    return "too_narrow";
  }

  if (total <= COUNT_BAND_HEALTHY_MAX) {
    return "healthy";
  }

  return "too_broad";
}
