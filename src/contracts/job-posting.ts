import { z } from "zod";
import { jobPreferenceSchema } from "./job-preference.js";
import {
  companySizeSchema,
  employmentTypeSchema,
  exclusionFlagSchema,
  experienceLevelSchema,
  experienceRequirementKindSchema,
  postingStatusSchema,
  regionCodeSchema,
  sourceKindSchema,
  workModeSchema,
  workScheduleFlagSchema,
} from "./enums.js";
import { jobFamilySchema, roleCodeSchema } from "./taxonomy.js";

/**
 * 공개되는 공고 형태.
 *
 * 공고 **본문은 포함되지 않는다.** 메타데이터, 추출 키워드, 원문 링크만
 * 저장·노출한다 (ingestion.md §5).
 */
export const httpUrlSchema = z.string().url().refine(
  (value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  },
  { message: "URL은 절대 HTTP(S) URL이어야 합니다." },
);

export const jobPostingSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1),
  companyName: z.string().min(1),
  companySize: companySizeSchema.nullable(),
  companySizeInferred: z.boolean(),
  jobFamily: jobFamilySchema.nullable(),
  roles: z.array(roleCodeSchema),
  regionCode: regionCodeSchema.nullable(),
  regionDetail: z.string().nullable(),
  employmentType: employmentTypeSchema.nullable(),
  experienceLevels: z.array(experienceLevelSchema),
  experienceRequirementKind: experienceRequirementKindSchema.default("UNSPECIFIED"),
  minExperienceYears: z.number().int().min(0).max(50).nullable(),
  maxExperienceYears: z.number().int().min(0).max(50).nullable().default(null),
  workModes: z.array(workModeSchema).default([]),
  workScheduleFlags: z.array(workScheduleFlagSchema).default([]),
  exclusionFlags: z.array(exclusionFlagSchema).default([]),
  salaryMin: z.number().int().nullable(),
  salaryMax: z.number().int().nullable(),
  salaryText: z.string().nullable(),
  techStack: z.array(z.string()),
  url: httpUrlSchema,
  postedAt: z.string().nullable(),
  closesAt: z.string().nullable(),
  isRolling: z.boolean(),
  status: postingStatusSchema,
  sourceId: z.string(),
  /** 같은 공고가 발견된 다른 소스들. */
  alsoFoundOn: z.array(z.string()),
});

export type JobPosting = z.infer<typeof jobPostingSchema>;

/** 소스 어댑터가 반환하는 정규화 전 원본. */
export interface RawPosting {
  readonly sourceKey: string;
  readonly title: string;
  readonly companyName: string;
  readonly url: string;
  readonly regionText: string | null;
  readonly employmentTypeText: string | null;
  readonly experienceText: string | null;
  readonly workModeText?: string | null;
  readonly workScheduleText?: string | null;
  readonly salaryText: string | null;
  readonly jobCategoryText: string | null;
  readonly employeeCount: number | null;
  readonly isPublicSector: boolean;
  readonly isForeignCompany: boolean;
  readonly postedAt: Date | null;
  readonly closesAt: Date | null;
  /**
   * 키워드 추출에만 쓰이는 임시 텍스트. 정규화 직후 버려지며 저장되지 않는다.
   * `contentHash` 계산에도 이 값을 쓴다.
   */
  readonly extractableText: string | null;
}

/** 정규화 후 영속화 직전 형태. */
export interface NormalizedPosting {
  readonly sourceId: string;
  readonly sourceKey: string;
  readonly dedupeKey: string;
  readonly title: string;
  readonly companyName: string;
  readonly companyNameRaw: string;
  readonly companySize: z.infer<typeof companySizeSchema> | null;
  readonly companySizeInferred: boolean;
  readonly jobFamily: z.infer<typeof jobFamilySchema> | null;
  readonly roles: readonly z.infer<typeof roleCodeSchema>[];
  readonly regionCode: z.infer<typeof regionCodeSchema> | null;
  readonly regionDetail: string | null;
  readonly employmentType: z.infer<typeof employmentTypeSchema> | null;
  readonly experienceLevels: readonly z.infer<typeof experienceLevelSchema>[];
  readonly experienceRequirementKind: z.infer<typeof experienceRequirementKindSchema>;
  readonly minExperienceYears: number | null;
  readonly maxExperienceYears: number | null;
  readonly workModes: readonly z.infer<typeof workModeSchema>[];
  readonly workScheduleFlags: readonly z.infer<typeof workScheduleFlagSchema>[];
  readonly exclusionFlags: readonly z.infer<typeof exclusionFlagSchema>[];
  readonly salaryMin: number | null;
  readonly salaryMax: number | null;
  readonly salaryText: string | null;
  readonly techStack: readonly string[];
  readonly keywords: readonly string[];
  readonly url: string;
  readonly postedAt: Date | null;
  readonly closesAt: Date | null;
  readonly isRolling: boolean;
  readonly contentHash: string;
}

/** 매칭 근거. 모든 피드 항목에 필수다 (Rules.md §6). */
export const MATCH_REASON_KINDS = ["match", "caution", "gap"] as const;
export const matchReasonKindSchema = z.enum(MATCH_REASON_KINDS);
export type MatchReasonKind = z.infer<typeof matchReasonKindSchema>;

export const matchReasonSchema = z.object({
  kind: matchReasonKindSchema,
  text: z.string().min(1),
  field: z.string().optional(),
});

export type MatchReason = z.infer<typeof matchReasonSchema>;

export const scoreBreakdownSchema = z.object({
  techMatch: z.number(),
  roleMatch: z.number(),
  regionMatch: z.number(),
  freshness: z.number(),
  penalty: z.number(),
});

export type ScoreBreakdown = z.infer<typeof scoreBreakdownSchema>;

/**
 * 피드 항목. `reasons`가 비어 있으면 안 된다 — 점수만 있는 응답은 계약 위반이다.
 */
export const jobFeedItemSchema = z.object({
  id: z.string().uuid(),
  rank: z.number().int().min(1),
  score: z.number().int().min(0).max(100),
  scoreBreakdown: scoreBreakdownSchema,
  reasons: z.array(matchReasonSchema).min(1),
  preference: jobPreferenceSchema,
  posting: jobPostingSchema,
});

export type JobFeedItem = z.infer<typeof jobFeedItemSchema>;

export const retrievalProjectionSchema = z.strictObject({
  searchTerms: z.array(z.string()).readonly(),
  regions: z.array(z.string()).readonly(),
});

export type RetrievalProjection = z.infer<typeof retrievalProjectionSchema>;

export const sourceSummaryEntrySchema = z.strictObject({
  sourceId: z.string(),
  kind: sourceKindSchema,
  displayName: z.string(),
  status: z.enum(["succeeded", "partial", "failed", "skipped"]),
  fetched: z.number().int().min(0),
  skipReason: z.string().nullable(),
  attemptedAt: z.iso.datetime(),
  retrievalProjection: retrievalProjectionSchema.optional(),
});

export type SourceSummaryEntry = z.infer<typeof sourceSummaryEntrySchema>;
