import { z } from "zod";

/** 회사 규모. 소스별 분류가 달라 6개로 정규화한다. */
export const COMPANY_SIZES = ["LARGE", "MID", "SMALL", "STARTUP", "PUBLIC", "FOREIGN"] as const;
export const companySizeSchema = z.enum(COMPANY_SIZES);
export type CompanySize = z.infer<typeof companySizeSchema>;

export const COMPANY_SIZE_LABELS: Readonly<Record<CompanySize, string>> = {
  LARGE: "대기업",
  MID: "중견기업",
  SMALL: "중소기업",
  STARTUP: "스타트업",
  PUBLIC: "공공·공기업",
  FOREIGN: "외국계",
};

export const EXPERIENCE_LEVELS = [
  "ENTRY",
  "YEAR_1",
  "YEAR_2",
  "YEAR_3",
  "YEAR_4_TO_5",
  "YEAR_6_TO_8",
  "YEAR_9_PLUS",
  "ANY",
] as const;
export const LEGACY_EXPERIENCE_LEVELS = ["INTERN", "JUNIOR"] as const;
export const experienceLevelSchema = z.preprocess(
  (value) => (value === "INTERN" ? "ENTRY" : value === "JUNIOR" ? "YEAR_1" : value),
  z.enum(EXPERIENCE_LEVELS),
);
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;

export const EXPERIENCE_LEVEL_LABELS: Readonly<Record<ExperienceLevel, string>> = {
  ENTRY: "신입",
  YEAR_1: "1년차",
  YEAR_2: "2년차",
  YEAR_3: "3년차",
  YEAR_4_TO_5: "4~5년차",
  YEAR_6_TO_8: "6~8년차",
  YEAR_9_PLUS: "9년차 이상",
  ANY: "경력 무관",
};

export const EMPLOYMENT_TYPES = [
  "FULL_TIME",
  "CONTRACT",
  "CONVERSION_INTERN",
  "EXPERIENCE_INTERN",
  "PROJECT",
] as const;
export const LEGACY_EMPLOYMENT_TYPES = ["INTERN", "TEMP"] as const;
export const employmentTypeSchema = z.preprocess(
  (value) => (value === "INTERN" ? "EXPERIENCE_INTERN" : value === "TEMP" ? "CONTRACT" : value),
  z.enum(EMPLOYMENT_TYPES),
);
export type EmploymentType = z.infer<typeof employmentTypeSchema>;

export const EMPLOYMENT_TYPE_LABELS: Readonly<Record<EmploymentType, string>> = {
  FULL_TIME: "정규직",
  CONTRACT: "계약직",
  CONVERSION_INTERN: "전환형 인턴",
  EXPERIENCE_INTERN: "체험형 인턴",
  PROJECT: "프로젝트형",
};

export const EXPERIENCE_REQUIREMENT_KINDS = [
  "ENTRY",
  "ANY",
  "RANGE",
  "MINIMUM",
  "MAXIMUM",
  "UNSPECIFIED",
] as const;
export const experienceRequirementKindSchema = z.enum(EXPERIENCE_REQUIREMENT_KINDS);
export type ExperienceRequirementKind = z.infer<typeof experienceRequirementKindSchema>;

export const WORK_MODES = ["ONSITE", "HYBRID", "REMOTE"] as const;
export const workModeSchema = z.enum(WORK_MODES);
export type WorkMode = z.infer<typeof workModeSchema>;

export const WORK_SCHEDULE_FLAGS = ["DAYTIME", "FLEXIBLE", "SHIFT_NIGHT"] as const;
export const workScheduleFlagSchema = z.enum(WORK_SCHEDULE_FLAGS);
export type WorkScheduleFlag = z.infer<typeof workScheduleFlagSchema>;

export const EXCLUSION_FLAGS = ["DISPATCH", "OUTSOURCED_ONSITE", "SHIFT_NIGHT", "RELOCATION"] as const;
export const exclusionFlagSchema = z.enum(EXCLUSION_FLAGS);
export type ExclusionFlag = z.infer<typeof exclusionFlagSchema>;

export const TARGET_START_AT = ["IMMEDIATE", "WITHIN_3M", "WITHIN_6M", "FLEXIBLE"] as const;
export const targetStartAtSchema = z.enum(TARGET_START_AT);
export type TargetStartAt = z.infer<typeof targetStartAtSchema>;

export const TARGET_START_AT_LABELS: Readonly<Record<TargetStartAt, string>> = {
  IMMEDIATE: "즉시",
  WITHIN_3M: "3개월 이내",
  WITHIN_6M: "6개월 이내",
  FLEXIBLE: "유동적",
};

/** 광역자치단체 + 원격. 소스의 상세 주소는 regionDetail에 따로 담는다. */
export const REGION_CODES = [
  "SEOUL",
  "GYEONGGI",
  "INCHEON",
  "BUSAN",
  "DAEGU",
  "DAEJEON",
  "GWANGJU",
  "ULSAN",
  "SEJONG",
  "GANGWON",
  "CHUNGBUK",
  "CHUNGNAM",
  "JEONBUK",
  "JEONNAM",
  "GYEONGBUK",
  "GYEONGNAM",
  "JEJU",
  "REMOTE",
] as const;
export const regionCodeSchema = z.enum(REGION_CODES);
export type RegionCode = z.infer<typeof regionCodeSchema>;

export const REGION_LABELS: Readonly<Record<RegionCode, string>> = {
  SEOUL: "서울",
  GYEONGGI: "경기",
  INCHEON: "인천",
  BUSAN: "부산",
  DAEGU: "대구",
  DAEJEON: "대전",
  GWANGJU: "광주",
  ULSAN: "울산",
  SEJONG: "세종",
  GANGWON: "강원",
  CHUNGBUK: "충북",
  CHUNGNAM: "충남",
  JEONBUK: "전북",
  JEONNAM: "전남",
  GYEONGBUK: "경북",
  GYEONGNAM: "경남",
  JEJU: "제주",
  REMOTE: "재택·원격",
};

/**
 * 인접 지역. 스코어링에서 부분 점수(regionMatch 60%)를 줄 때 쓴다.
 * 수도권과 인접 광역권만 정의하고, 나머지는 인접 없음으로 둔다.
 */
export const ADJACENT_REGIONS: Readonly<Partial<Record<RegionCode, readonly RegionCode[]>>> = {
  SEOUL: ["GYEONGGI", "INCHEON"],
  GYEONGGI: ["SEOUL", "INCHEON"],
  INCHEON: ["SEOUL", "GYEONGGI"],
  DAEJEON: ["SEJONG", "CHUNGNAM", "CHUNGBUK"],
  SEJONG: ["DAEJEON", "CHUNGNAM", "CHUNGBUK"],
  CHUNGNAM: ["DAEJEON", "SEJONG", "CHUNGBUK"],
  CHUNGBUK: ["DAEJEON", "SEJONG", "CHUNGNAM"],
  BUSAN: ["ULSAN", "GYEONGNAM"],
  ULSAN: ["BUSAN", "GYEONGNAM"],
  GYEONGNAM: ["BUSAN", "ULSAN", "DAEGU"],
  DAEGU: ["GYEONGBUK", "GYEONGNAM"],
  GYEONGBUK: ["DAEGU"],
  GWANGJU: ["JEONNAM", "JEONBUK"],
  JEONNAM: ["GWANGJU", "JEONBUK"],
  JEONBUK: ["GWANGJU", "JEONNAM"],
};

/** 공고 생명주기. 재수집에서 연속으로 발견되지 않으면 단계적으로 내려간다. */
export const POSTING_STATUSES = ["open", "likely_closed", "closed"] as const;
export const postingStatusSchema = z.enum(POSTING_STATUSES);
export type PostingStatus = z.infer<typeof postingStatusSchema>;

export const SESSION_STATUSES = [
  "interviewing",
  "criteria_ready",
  "collecting",
  "ready",
  "collection_failed",
  "abandoned",
] as const;
export const sessionStatusSchema = z.enum(SESSION_STATUSES);
export type SessionStatus = z.infer<typeof sessionStatusSchema>;

export const SOURCE_KINDS = ["official-api", "ats-api", "html-crawl"] as const;
export const sourceKindSchema = z.enum(SOURCE_KINDS);
export type SourceKind = z.infer<typeof sourceKindSchema>;

/**
 * 중복 공고 대표 선정 우선순위. 숫자가 클수록 우선한다.
 * 공식 API가 크롤링 결과보다 신뢰도가 높다 (ingestion.md §7).
 */
export const SOURCE_KIND_TRUST: Readonly<Record<SourceKind, number>> = {
  "official-api": 3,
  "ats-api": 2,
  "html-crawl": 1,
};
