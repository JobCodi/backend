import { createHash } from "node:crypto";
import {
  EMPLOYMENT_TYPE_LABELS,
  JOB_FAMILY_TAXONOMY,
  REGION_LABELS,
  httpUrlSchema,
  type CompanySize,
  type EmploymentType,
  type ExperienceLevel,
  type ExperienceRequirementKind,
  type ExclusionFlag,
  type JobFamilyCode,
  type NormalizedPosting,
  type RawPosting,
  type RegionCode,
  type RoleCode,
  type WorkMode,
  type WorkScheduleFlag,
} from "../contracts/index.js";

/**
 * Generic (source-agnostic) normalization helpers shared by every adapter.
 *
 * ingestion.md §6 describes per-source mapping tables living under
 * `src/modules/ingestion/mappings`. This pass keeps adapter implementations
 * in `src/job-mcp` (see final report deviation notes), so role/family
 * mapping here is alias-based against the shared taxonomy rather than a hand-maintained per-source table. Unmapped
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
  { type: "CONVERSION_INTERN", patterns: ["채용연계형 인턴", "채용 연계형 인턴", "정규직 전환", "전환형 인턴"] },
  { type: "FULL_TIME", patterns: ["정규직", "정규 직"] },
  { type: "CONTRACT", patterns: ["계약직"] },
  { type: "PROJECT", patterns: ["프리랜서", "프로젝트 계약", "외주 프로젝트"] },
  { type: "EXPERIENCE_INTERN", patterns: ["체험형 인턴", "인턴"] },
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

export interface ParsedExperienceRequirement {
  readonly kind: ExperienceRequirementKind;
  readonly minExperienceYears: number | null;
  readonly maxExperienceYears: number | null;
}

const UNSPECIFIED_EXPERIENCE: ParsedExperienceRequirement = {
  kind: "UNSPECIFIED",
  minExperienceYears: null,
  maxExperienceYears: null,
};

export function parseExperienceRequirement(text: string | null): ParsedExperienceRequirement {
  if (text === null || text.trim().length === 0) {
    return UNSPECIFIED_EXPERIENCE;
  }
  const normalized = text.replace(/\s+/g, " ");
  if (/^(?:경력\s*)?무관$|신입(?:\s*[·/]\s*|\s+)경력(?:\s*무관)?|경력\s*무관/.test(normalized)) {
    return { kind: "ANY", minExperienceYears: null, maxExperienceYears: null };
  }
  if (normalized.includes("신입")) {
    return { kind: "ENTRY", minExperienceYears: 0, maxExperienceYears: 0 };
  }
  const range = /(?:경력\s*)?(\d+)\s*년?\s*[~∼-]\s*(\d+)\s*년/.exec(normalized);
  if (range?.[1] !== undefined && range[2] !== undefined) {
    return {
      kind: "RANGE",
      minExperienceYears: Number.parseInt(range[1], 10),
      maxExperienceYears: Number.parseInt(range[2], 10),
    };
  }
  const minimum = /(?:경력\s*)?(\d+)\s*년\s*이상/.exec(normalized);
  if (minimum?.[1] !== undefined) {
    return { kind: "MINIMUM", minExperienceYears: Number.parseInt(minimum[1], 10), maxExperienceYears: null };
  }
  const maximum = /(?:경력\s*)?(\d+)\s*년\s*이하/.exec(normalized);
  if (maximum?.[1] !== undefined) {
    return { kind: "MAXIMUM", minExperienceYears: null, maxExperienceYears: Number.parseInt(maximum[1], 10) };
  }
  return UNSPECIFIED_EXPERIENCE;
}

const REFINED_EXPERIENCE_BANDS: ReadonlyArray<{
  readonly level: ExperienceLevel;
  readonly representativeYears: number;
}> = [
  { level: "ENTRY", representativeYears: 0 },
  { level: "YEAR_1", representativeYears: 1 },
  { level: "YEAR_2", representativeYears: 2 },
  { level: "YEAR_3", representativeYears: 3 },
  { level: "YEAR_4_TO_5", representativeYears: 4 },
  { level: "YEAR_6_TO_8", representativeYears: 6 },
  { level: "YEAR_9_PLUS", representativeYears: 9 },
];

export function parseExperienceLevels(text: string | null): readonly ExperienceLevel[] {
  const requirement = parseExperienceRequirement(text);

  if (requirement.kind === "ENTRY") {
    return ["ENTRY"];
  }
  if (requirement.kind === "ANY") {
    return REFINED_EXPERIENCE_BANDS.map(({ level }) => level);
  }
  if (requirement.kind === "RANGE") {
    return REFINED_EXPERIENCE_BANDS.filter(
      ({ representativeYears }) =>
        requirement.minExperienceYears !== null &&
        requirement.maxExperienceYears !== null &&
        representativeYears >= requirement.minExperienceYears &&
        representativeYears <= requirement.maxExperienceYears,
    ).map(({ level }) => level);
  }
  if (requirement.kind === "MINIMUM") {
    return REFINED_EXPERIENCE_BANDS.filter(
      ({ representativeYears }) =>
        requirement.minExperienceYears !== null && representativeYears >= requirement.minExperienceYears,
    ).map(({ level }) => level);
  }
  if (requirement.kind === "MAXIMUM") {
    return REFINED_EXPERIENCE_BANDS.filter(
      ({ representativeYears }) =>
        requirement.maxExperienceYears !== null && representativeYears <= requirement.maxExperienceYears,
    ).map(({ level }) => level);
  }
  return [];
}

export function parseWorkModes(text: string | null): readonly WorkMode[] {
  if (text === null) {
    return [];
  }
  const modes = new Set<WorkMode>();
  if (/출근|상주/.test(text)) modes.add("ONSITE");
  if (/하이브리드|재택\s*병행/.test(text)) modes.add("HYBRID");
  if (/완전\s*재택|완전\s*원격|원격\s*근무|리모트/.test(text)) modes.add("REMOTE");
  return [...modes];
}

export function parseWorkScheduleFlags(text: string | null): readonly WorkScheduleFlag[] {
  if (text === null) {
    return [];
  }
  const flags = new Set<WorkScheduleFlag>();
  if (/주간\s*근무|일반\s*주간/.test(text)) flags.add("DAYTIME");
  if (/유연근무/.test(text)) flags.add("FLEXIBLE");
  if (/교대|야간|당직/.test(text)) flags.add("SHIFT_NIGHT");
  return [...flags];
}

interface ExclusionSignal {
  readonly flag: ExclusionFlag;
  readonly positive: RegExp;
  readonly negative: RegExp;
}

const EXCLUSION_SIGNALS: readonly ExclusionSignal[] = [
  {
    flag: "DISPATCH",
    positive: /인력\s*파견|파견/,
    negative: /(?:인력\s*)?파견\s*(?:이\s*)?(?:아님|아니(?:다|며|고|고요)?|없(?:음|습니다)?)/,
  },
  {
    flag: "OUTSOURCED_ONSITE",
    positive: /도급|외주\s*상주|고객사\s*상주/,
    negative:
      /(?:도급|외주\s*상주|고객사\s*상주)\s*(?:이\s*)?(?:아님|아니(?:다|며|고|고요)?|없(?:음|습니다)?|하(?:지\s*)?않(?:음|습니다)?)/,
  },
  {
    flag: "SHIFT_NIGHT",
    positive: /교대|야간|당직/,
    negative:
      /(?:교대(?:\s*근무)?|야간(?:\s*근무)?|당직)\s*(?:이\s*)?(?:아님|아니(?:다|며|고|고요)?|없(?:음|습니다)?|하(?:지\s*)?않(?:음|습니다)?)/,
  },
  {
    flag: "RELOCATION",
    positive: /지방\s*발령|순환\s*근무|전국\s*배치/,
    negative:
      /(?:지방\s*발령|순환\s*근무|전국\s*배치)\s*(?:이\s*)?(?:아님|아니(?:다|며|고|고요)?|없(?:음|습니다)?|하(?:지\s*)?않(?:음|습니다)?)/,
  },
];

function hasPositiveExclusionSignal(text: string, signal: ExclusionSignal): boolean {
  return text
    .split(/[,.!;\n]/)
    .some((clause) => signal.positive.test(clause) && !signal.negative.test(clause));
}

export function parseExclusionFlags(text: string | null): readonly ExclusionFlag[] {
  if (text === null) {
    return [];
  }
  const flags = new Set<ExclusionFlag>();
  for (const signal of EXCLUSION_SIGNALS) {
    if (hasPositiveExclusionSignal(text, signal)) {
      flags.add(signal.flag);
    }
  }
  return [...flags];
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
  const experienceRequirement = parseExperienceRequirement(raw.experienceText);
  const workText = [raw.workModeText, raw.extractableText]
    .filter((value): value is string => value !== null && value !== undefined)
    .join(" ");
  const scheduleText = [raw.workScheduleText, raw.extractableText]
    .filter((value): value is string => value !== null && value !== undefined)
    .join(" ");
  const exclusionText = [raw.workModeText, raw.workScheduleText, raw.extractableText]
    .filter((value): value is string => value !== null && value !== undefined)
    .join(" ");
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
    experienceRequirementKind: experienceRequirement.kind,
    minExperienceYears: experienceRequirement.minExperienceYears,
    maxExperienceYears: experienceRequirement.maxExperienceYears,
    workModes: parseWorkModes(workText),
    workScheduleFlags: parseWorkScheduleFlags(scheduleText),
    exclusionFlags: parseExclusionFlags(exclusionText),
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
