import { createHash } from "node:crypto";
import {
  EMPLOYMENT_TYPE_LABELS,
  EXPERIENCE_LEVEL_LABELS,
  JOB_FAMILY_TAXONOMY,
  REGION_LABELS,
  httpUrlSchema,
  type CompanySize,
  type EmploymentType,
  type ExperienceLevel,
  type JobFamilyCode,
  type NormalizedPosting,
  type RawPosting,
  type RegionCode,
  type RoleCode,
} from "@jobcodi/contracts";

/**
 * Generic (source-agnostic) normalization helpers shared by every adapter.
 *
 * ingestion.md §6 describes per-source mapping tables living under
 * `apps/api/src/modules/ingestion/mappings`. Because this pass keeps adapter
 * implementations inside `packages/job-mcp` (see final report deviation
 * notes), role/family mapping here is alias-based against the shared
 * taxonomy rather than a hand-maintained per-source table. Unmapped
 * categories fall back to `jobFamily: null` per data-model.md §5 — "추측해서
 * 억지 매핑하지 않는다" (never force-guess a mapping).
 */

const CORP_AFFIXES = [
  "주식회사",
  "㈜",
  "(주)",
  "유한회사",
  "합자회사",
  "재단법인",
  "사단법인",
];

export function normalizeCompanyName(raw: string): string {
  let name = raw.trim();
  for (const affix of CORP_AFFIXES) {
    name = name.split(affix).join("");
  }
  return name.replace(/\s+/g, " ").trim();
}

const EMPLOYEE_COUNT_BANDS: ReadonlyArray<{
  readonly max: number;
  readonly size: CompanySize;
}> = [
  { max: 49, size: "STARTUP" },
  { max: 299, size: "SMALL" },
  { max: 999, size: "MID" },
  { max: Number.POSITIVE_INFINITY, size: "LARGE" },
];

export interface InferredCompanySize {
  readonly size: CompanySize | null;
  readonly inferred: boolean;
}

/** ingestion.md §6.1 — employee-count based company size inference. */
export function inferCompanySize(
  explicitSize: CompanySize | null,
  employeeCount: number | null,
  isPublicSector: boolean,
  isForeignCompany: boolean,
): InferredCompanySize {
  if (explicitSize !== null) {
    return { size: explicitSize, inferred: false };
  }
  if (isPublicSector) {
    return { size: "PUBLIC", inferred: true };
  }
  if (isForeignCompany) {
    return { size: "FOREIGN", inferred: true };
  }
  if (employeeCount === null) {
    return { size: null, inferred: false };
  }
  const band = EMPLOYEE_COUNT_BANDS.find((entry) => employeeCount <= entry.max);
  return { size: band?.size ?? null, inferred: true };
}

export interface ParsedRegion {
  readonly code: RegionCode | null;
  readonly detail: string | null;
}

export function parseRegion(text: string | null): ParsedRegion {
  if (text === null || text.trim().length === 0) {
    return { code: null, detail: null };
  }
  const trimmed = text.trim();
  if (/원격|재택|리모트/.test(trimmed)) {
    return { code: "REMOTE", detail: null };
  }
  for (const [code, label] of Object.entries(REGION_LABELS) as [RegionCode, string][]) {
    if (code === "REMOTE") {
      continue;
    }
    if (trimmed.includes(label)) {
      const detail = trimmed.replace(label, "").trim();
      return { code, detail: detail.length > 0 ? detail : null };
    }
  }
  return { code: null, detail: trimmed };
}

const EMPLOYMENT_TYPE_ALIASES: ReadonlyArray<{
  readonly type: EmploymentType;
  readonly patterns: readonly string[];
}> = [
  { type: "FULL_TIME", patterns: ["정규직", "정규 직"] },
  { type: "CONTRACT", patterns: ["계약직"] },
  { type: "INTERN", patterns: ["인턴"] },
  { type: "TEMP", patterns: ["체험형", "단기"] },
];

export function parseEmploymentType(text: string | null): EmploymentType | null {
  if (text === null) {
    return null;
  }
  for (const alias of EMPLOYMENT_TYPE_ALIASES) {
    if (alias.patterns.some((pattern) => text.includes(pattern))) {
      return alias.type;
    }
  }
  for (const [type, label] of Object.entries(EMPLOYMENT_TYPE_LABELS) as [
    EmploymentType,
    string,
  ][]) {
    if (text.includes(label)) {
      return type;
    }
  }
  return null;
}

export function parseExperienceLevels(text: string | null): readonly ExperienceLevel[] {
  if (text === null || text.trim().length === 0) {
    return [];
  }
  const levels = new Set<ExperienceLevel>();
  if (text.includes("신입") || text.includes("경력무관") || text.includes("경력 무관")) {
    levels.add("ENTRY");
  }
  if (text.includes(EXPERIENCE_LEVEL_LABELS.INTERN) || text.includes("인턴")) {
    levels.add("INTERN");
  }
  if (/경력\s*(\d+)\s*년/.test(text)) {
    const match = /경력\s*(\d+)\s*년/.exec(text);
    const years = match?.[1] !== undefined ? Number.parseInt(match[1], 10) : null;
    if (years !== null && years <= 3) {
      levels.add("JUNIOR");
    }
  } else if (text.includes("경력") && !text.includes("신입")) {
    // "경력" mentioned without an explicit year bound and without 신입:
    // conservatively treat as junior-eligible rather than guessing a senior band.
    levels.add("JUNIOR");
  }
  return [...levels];
}

export interface ParsedSalary {
  readonly min: number | null;
  readonly max: number | null;
}

/** Best-effort parse of Korean salary text, e.g. "3,200만원 이상". */
export function parseSalary(text: string | null): ParsedSalary {
  if (text === null) {
    return { min: null, max: null };
  }
  const normalized = text.replace(/,/g, "");
  const manwonMatches = [...normalized.matchAll(/(\d+)\s*만\s*원/g)].map(
    (match) => Number.parseInt(match[1] ?? "0", 10) * 10_000,
  );
  if (manwonMatches.length === 0) {
    return { min: null, max: null };
  }
  if (manwonMatches.length === 1) {
    const value = manwonMatches[0] ?? null;
    if (normalized.includes("이상")) {
      return { min: value, max: null };
    }
    if (normalized.includes("이하")) {
      return { min: null, max: value };
    }
    return { min: value, max: value };
  }
  const sorted = [...manwonMatches].sort((a, b) => a - b);
  return { min: sorted[0] ?? null, max: sorted[sorted.length - 1] ?? null };
}

const TECH_KEYWORDS: readonly string[] = [
  "Java",
  "Spring",
  "Spring Boot",
  "Kotlin",
  "Python",
  "Django",
  "Flask",
  "FastAPI",
  "Node.js",
  "NestJS",
  "Express",
  "TypeScript",
  "JavaScript",
  "Go",
  "Golang",
  "Rust",
  "C++",
  "C#",
  ".NET",
  "PHP",
  "Laravel",
  "Ruby",
  "Rails",
  "React",
  "Vue",
  "Angular",
  "Next.js",
  "Swift",
  "iOS",
  "Android",
  "Flutter",
  "React Native",
  "MySQL",
  "PostgreSQL",
  "MongoDB",
  "Redis",
  "Elasticsearch",
  "Kafka",
  "RabbitMQ",
  "AWS",
  "GCP",
  "Azure",
  "Docker",
  "Kubernetes",
  "Terraform",
  "Jenkins",
  "GraphQL",
  "gRPC",
  "TensorFlow",
  "PyTorch",
  "Spark",
  "Hadoop",
  "Airflow",
];

export function extractTechStack(text: string | null): readonly string[] {
  if (text === null) {
    return [];
  }
  const found = new Set<string>();
  for (const keyword of TECH_KEYWORDS) {
    const pattern = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, "i");
    if (pattern.test(text)) {
      found.add(keyword);
    }
  }
  return [...found];
}

const DOMAIN_KEYWORDS: readonly string[] = [
  "금융",
  "핀테크",
  "커머스",
  "이커머스",
  "B2B",
  "B2C",
  "SaaS",
  "게임",
  "헬스케어",
  "물류",
  "교육",
  "미디어",
  "광고",
  "보안",
  "블록체인",
];

export function extractDomainKeywords(text: string | null): readonly string[] {
  if (text === null) {
    return [];
  }
  return DOMAIN_KEYWORDS.filter((keyword) =>
    text.toLowerCase().includes(keyword.toLowerCase()),
  );
}

export function mapRoleAndFamily(categoryText: string | null): {
  readonly jobFamily: JobFamilyCode | null;
  readonly roles: readonly RoleCode[];
} {
  if (categoryText === null || categoryText.trim().length === 0) {
    return { jobFamily: null, roles: [] };
  }
  const matchedRoles: RoleCode[] = [];
  for (const family of JOB_FAMILY_TAXONOMY) {
    for (const role of family.roles) {
      const terms = [role.label, ...role.aliases];
      if (terms.some((term) => categoryText.includes(term))) {
        matchedRoles.push(role.code);
      }
    }
  }
  if (matchedRoles.length === 0) {
    return { jobFamily: null, roles: [] };
  }
  const firstFamily = JOB_FAMILY_TAXONOMY.find((family) =>
    family.roles.some((role) => role.code === matchedRoles[0]),
  );
  return { jobFamily: firstFamily?.code ?? null, roles: matchedRoles };
}

export function computeContentHash(extractableText: string | null): string {
  return createHash("sha256").update(extractableText ?? "").digest("hex");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Turns a `RawPosting` into a `NormalizedPosting`. The full body
 * (`extractableText`) is read here for keyword extraction and content
 * hashing and then discarded — it is never copied onto the normalized
 * record (ingestion.md §5).
 */
export function normalizePosting(raw: RawPosting, sourceId: string): NormalizedPosting | null {
  const url = httpUrlSchema.safeParse(raw.url);
  if (!url.success) {
    return null;
  }

  const companyName = normalizeCompanyName(raw.companyName);
  const { size, inferred } = inferCompanySize(
    null,
    raw.employeeCount,
    raw.isPublicSector,
    raw.isForeignCompany,
  );
  const region = parseRegion(raw.regionText);
  const employmentType = parseEmploymentType(raw.employmentTypeText);
  const experienceLevels = parseExperienceLevels(raw.experienceText);
  const salary = parseSalary(raw.salaryText);
  const { jobFamily, roles } = mapRoleAndFamily(raw.jobCategoryText);
  const techStack = extractTechStack(
    [raw.title, raw.extractableText].filter((v): v is string => v !== null).join(" "),
  );
  const keywords = extractDomainKeywords(
    [raw.title, raw.extractableText].filter((v): v is string => v !== null).join(" "),
  );

  return {
    sourceId,
    sourceKey: raw.sourceKey,
    dedupeKey: "", // filled in by dedupe.ts after this record exists
    title: raw.title.trim(),
    companyName,
    companyNameRaw: raw.companyName,
    companySize: size,
    companySizeInferred: inferred,
    jobFamily,
    roles,
    regionCode: region.code,
    regionDetail: region.detail,
    employmentType,
    experienceLevels,
    minExperienceYears: null,
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryText: raw.salaryText,
    techStack,
    keywords,
    url: url.data,
    postedAt: raw.postedAt,
    closesAt: raw.closesAt,
    isRolling: raw.closesAt === null,
    contentHash: computeContentHash(raw.extractableText),
  };
}
