import { z } from "zod";
import {
  COMPANY_SIZE_LABELS,
  COMPANY_SIZES,
  EMPLOYMENT_TYPE_LABELS,
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVEL_LABELS,
  EXPERIENCE_LEVELS,
  REGION_CODES,
  REGION_LABELS,
} from "./enums.js";

/**
 * 직군·역할 taxonomy.
 *
 * DB 코드 테이블이 아니라 정적 상수로 관리한다. 마이그레이션 없이 배포로
 * 바뀌어야 하고, LLM 프롬프트에 그대로 주입되기 때문이다 (data-model.md §5).
 */

export const JOB_FAMILIES = [
  "DEV",
  "PM",
  "DESIGN",
  "MARKETING",
  "SALES",
  "DATA",
  "CORPORATE",
  "MANUFACTURING",
] as const;
export const jobFamilySchema = z.enum(JOB_FAMILIES);
export type JobFamilyCode = z.infer<typeof jobFamilySchema>;

export const ROLE_CODES = [
  // DEV
  "BACKEND",
  "FRONTEND",
  "FULLSTACK",
  "MOBILE",
  "DEVOPS",
  "DATA_ENGINEER",
  "ML_ENGINEER",
  "QA",
  "SECURITY",
  "EMBEDDED",
  // PM
  "PRODUCT_MANAGER",
  "SERVICE_PLANNER",
  "BIZ_PLANNER",
  "PROJECT_MANAGER",
  // DESIGN
  "UX_UI",
  "BX_BRAND",
  "GRAPHIC",
  "PRODUCT_DESIGN",
  // MARKETING
  "PERFORMANCE",
  "CRM",
  "CONTENT",
  "BRAND_MARKETING",
  "GROWTH",
  // SALES
  "B2B_SALES",
  "B2C_SALES",
  "SALES_ENGINEER",
  "CS",
  // DATA
  "DATA_ANALYST",
  "BI_ANALYST",
  "DATA_SCIENTIST",
  // CORPORATE
  "HR",
  "FINANCE",
  "ACCOUNTING",
  "LEGAL",
  "GA",
  "STRATEGY",
  // MANUFACTURING
  "PRODUCTION",
  "QUALITY",
  "RND_ENGINEER",
  "FACILITY",
] as const;
export const roleCodeSchema = z.enum(ROLE_CODES);
export type RoleCode = z.infer<typeof roleCodeSchema>;

export interface RoleEntry {
  readonly code: RoleCode;
  readonly label: string;
  /** 검색 키워드로 확장할 때 쓰는 별칭. 소스마다 표기가 다르다. */
  readonly aliases: readonly string[];
}

export interface JobFamilyEntry {
  readonly code: JobFamilyCode;
  readonly label: string;
  readonly roles: readonly RoleEntry[];
}

export const JOB_FAMILY_TAXONOMY: readonly JobFamilyEntry[] = [
  {
    code: "DEV",
    label: "개발",
    roles: [
      { code: "BACKEND", label: "백엔드", aliases: ["서버 개발", "백엔드 개발", "server", "backend"] },
      { code: "FRONTEND", label: "프론트엔드", aliases: ["프론트 개발", "웹 개발", "frontend"] },
      { code: "FULLSTACK", label: "풀스택", aliases: ["풀스택 개발", "fullstack"] },
      { code: "MOBILE", label: "모바일", aliases: ["안드로이드", "iOS", "앱 개발", "android"] },
      { code: "DEVOPS", label: "인프라·DevOps", aliases: ["인프라", "SRE", "시스템 엔지니어", "devops"] },
      { code: "DATA_ENGINEER", label: "데이터 엔지니어", aliases: ["데이터 파이프라인", "data engineer"] },
      { code: "ML_ENGINEER", label: "ML 엔지니어", aliases: ["머신러닝", "AI 엔지니어", "ml engineer"] },
      { code: "QA", label: "QA", aliases: ["품질 보증", "테스트 엔지니어", "qa engineer"] },
      { code: "SECURITY", label: "보안", aliases: ["정보보안", "보안 엔지니어", "security"] },
      { code: "EMBEDDED", label: "임베디드", aliases: ["펌웨어", "embedded"] },
    ],
  },
  {
    code: "PM",
    label: "기획·PM",
    roles: [
      { code: "PRODUCT_MANAGER", label: "프로덕트 매니저", aliases: ["PM", "PO", "product manager"] },
      { code: "SERVICE_PLANNER", label: "서비스 기획", aliases: ["서비스기획", "웹 기획"] },
      { code: "BIZ_PLANNER", label: "사업 기획", aliases: ["사업기획", "전략 기획"] },
      { code: "PROJECT_MANAGER", label: "프로젝트 매니저", aliases: ["PMO", "project manager"] },
    ],
  },
  {
    code: "DESIGN",
    label: "디자인",
    roles: [
      { code: "UX_UI", label: "UX·UI", aliases: ["UI 디자인", "UX 디자인", "product designer"] },
      { code: "BX_BRAND", label: "BX·브랜드", aliases: ["브랜드 디자인", "BX"] },
      { code: "GRAPHIC", label: "그래픽", aliases: ["편집 디자인", "graphic"] },
      { code: "PRODUCT_DESIGN", label: "제품 디자인", aliases: ["산업 디자인", "industrial design"] },
    ],
  },
  {
    code: "MARKETING",
    label: "마케팅",
    roles: [
      { code: "PERFORMANCE", label: "퍼포먼스", aliases: ["퍼포먼스 마케팅", "광고 운영"] },
      { code: "CRM", label: "CRM", aliases: ["CRM 마케팅", "리텐션"] },
      { code: "CONTENT", label: "콘텐츠", aliases: ["콘텐츠 마케팅", "SNS"] },
      { code: "BRAND_MARKETING", label: "브랜드", aliases: ["브랜드 마케팅"] },
      { code: "GROWTH", label: "그로스", aliases: ["그로스 해킹", "growth"] },
    ],
  },
  {
    code: "SALES",
    label: "영업",
    roles: [
      { code: "B2B_SALES", label: "B2B 영업", aliases: ["기업 영업", "법인 영업"] },
      { code: "B2C_SALES", label: "B2C 영업", aliases: ["리테일 영업"] },
      { code: "SALES_ENGINEER", label: "세일즈 엔지니어", aliases: ["기술 영업", "SE"] },
      { code: "CS", label: "고객 지원", aliases: ["CS", "고객 성공", "customer success"] },
    ],
  },
  {
    code: "DATA",
    label: "데이터",
    roles: [
      { code: "DATA_ANALYST", label: "데이터 분석", aliases: ["데이터 분석가", "data analyst"] },
      { code: "BI_ANALYST", label: "BI 분석", aliases: ["BI", "비즈니스 분석"] },
      { code: "DATA_SCIENTIST", label: "데이터 사이언티스트", aliases: ["data scientist"] },
    ],
  },
  {
    code: "CORPORATE",
    label: "경영지원",
    roles: [
      { code: "HR", label: "인사", aliases: ["HR", "인사 담당", "채용"] },
      { code: "FINANCE", label: "재무", aliases: ["재무 기획", "FP&A"] },
      { code: "ACCOUNTING", label: "회계", aliases: ["회계 담당", "결산"] },
      { code: "LEGAL", label: "법무", aliases: ["법무 담당", "컴플라이언스"] },
      { code: "GA", label: "총무", aliases: ["총무 담당", "경영 지원"] },
      { code: "STRATEGY", label: "전략", aliases: ["경영 전략", "전략 기획"] },
    ],
  },
  {
    code: "MANUFACTURING",
    label: "생산·제조",
    roles: [
      { code: "PRODUCTION", label: "생산 관리", aliases: ["생산관리", "공정 관리"] },
      { code: "QUALITY", label: "품질 관리", aliases: ["품질관리", "QC", "QA 엔지니어"] },
      { code: "RND_ENGINEER", label: "연구개발", aliases: ["R&D", "연구원"] },
      { code: "FACILITY", label: "설비", aliases: ["설비 관리", "유지 보수"] },
    ],
  },
];

const ROLES_BY_FAMILY: ReadonlyMap<JobFamilyCode, readonly RoleCode[]> = new Map(
  JOB_FAMILY_TAXONOMY.map((family) => [family.code, family.roles.map((role) => role.code)]),
);

const FAMILY_BY_ROLE: ReadonlyMap<RoleCode, JobFamilyCode> = new Map(
  JOB_FAMILY_TAXONOMY.flatMap((family) =>
    family.roles.map((role) => [role.code, family.code] as const),
  ),
);

const ROLE_BY_CODE: ReadonlyMap<RoleCode, RoleEntry> = new Map(
  JOB_FAMILY_TAXONOMY.flatMap((family) => family.roles.map((role) => [role.code, role] as const)),
);

export function rolesOfFamily(family: JobFamilyCode): readonly RoleCode[] {
  return ROLES_BY_FAMILY.get(family) ?? [];
}

export function familyOfRole(role: RoleCode): JobFamilyCode | null {
  return FAMILY_BY_ROLE.get(role) ?? null;
}

export function roleEntry(role: RoleCode): RoleEntry | null {
  return ROLE_BY_CODE.get(role) ?? null;
}

/** 역할이 해당 직군에 속하는지. 조건 검증에서 쓴다. */
export function isRoleInFamily(role: RoleCode, family: JobFamilyCode): boolean {
  return FAMILY_BY_ROLE.get(role) === family;
}

/** 역할 코드를 소스 질의용 검색어로 확장한다. 라벨과 별칭을 합친다. */
export function roleSearchTerms(role: RoleCode): readonly string[] {
  const entry = ROLE_BY_CODE.get(role);
  if (entry === undefined) {
    return [];
  }

  return [entry.label, ...entry.aliases];
}

export const TAXONOMY_KINDS = [
  "job_family",
  "role",
  "company_size",
  "region",
  "employment_type",
  "experience_level",
] as const;
export const taxonomyKindSchema = z.enum(TAXONOMY_KINDS);
export type TaxonomyKind = z.infer<typeof taxonomyKindSchema>;

export interface TaxonomyEntry {
  readonly code: string;
  readonly label: string;
  /** job_family 조회일 때만 채워진다. */
  readonly roles?: readonly { readonly code: string; readonly label: string }[];
}

/**
 * 단일 taxonomy 종류를 평평한 엔트리 목록으로 반환한다.
 * MCP `list_taxonomy` 툴과 REST `/taxonomy`가 같은 소스를 쓰게 한다.
 */
export function taxonomyEntries(kind: TaxonomyKind): readonly TaxonomyEntry[] {
  switch (kind) {
    case "job_family":
      return JOB_FAMILY_TAXONOMY.map((family) => ({
        code: family.code,
        label: family.label,
        roles: family.roles.map((role) => ({ code: role.code, label: role.label })),
      }));
    case "role":
      return JOB_FAMILY_TAXONOMY.flatMap((family) =>
        family.roles.map((role) => ({ code: role.code, label: role.label })),
      );
    case "company_size":
      return COMPANY_SIZES.map((code) => ({ code, label: COMPANY_SIZE_LABELS[code] }));
    case "region":
      return REGION_CODES.map((code) => ({ code, label: REGION_LABELS[code] }));
    case "employment_type":
      return EMPLOYMENT_TYPES.map((code) => ({ code, label: EMPLOYMENT_TYPE_LABELS[code] }));
    case "experience_level":
      return EXPERIENCE_LEVELS.map((code) => ({ code, label: EXPERIENCE_LEVEL_LABELS[code] }));
  }
}
