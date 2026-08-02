import { REGION_LABELS, roleSearchTerms, type RoleCode } from "../../../contracts/src/index.js";
import type { FetchContext, NormalizedQuery, SourceAdapter, SourceCompliance, SourceSearchResult } from "../types.js";

/**
 * ⚠️ DEV-ONLY ADAPTER — NOT A PRODUCTION SOURCE ⚠️
 *
 * `work24`/`saramin` need API keys we don't have in this environment, and
 * `greenhouse`/`lever` need an operator-curated board list
 * (`config/ats-boards.json`) that also starts empty. Without at least one
 * enabled source, the collection pipeline can never be exercised end-to-end.
 *
 * `mockSeedAdapter` deterministically synthesizes a handful of `RawPosting`
 * records shaped to roughly match whatever `SearchCriteria` the caller
 * passes in, so `POST /sessions/:id/criteria/confirm` → `GET .../feed` has
 * something real to score and dedupe. It never calls the network and never
 * represents a real employer or job posting.
 *
 * Gated by `INGEST_MOCK_ENABLED` (default: enabled outside of
 * `NODE_ENV=production`, disabled in production unless explicitly turned
 * on). Do not point this adapter's output at real users without clearly
 * labeling it as synthetic data.
 */

const MOCK_COMPANIES = [
  "코디랩스",
  "브릿지테크",
  "넥스트페이먼츠",
  "그린커머스",
  "판교소프트",
  "리버스랩",
  "클라우드나인",
  "스퀘어웍스",
];

const MOCK_TECH_POOL = [
  "Java",
  "Spring",
  "Kotlin",
  "Python",
  "Django",
  "Node.js",
  "TypeScript",
  "React",
  "MySQL",
  "PostgreSQL",
  "AWS",
  "Docker",
];

function djb2(input: string): number {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return hash >>> 0;
}

/** Deterministic PRNG (mulberry32) so the same query always yields the same postings. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) {
    throw new RangeError("pick() called with an empty array.");
  }
  return item;
}

function roleLabel(role: RoleCode | undefined): string {
  if (role === undefined) {
    return "채용";
  }
  const terms = roleSearchTerms(role);
  return terms[0] ?? role;
}

function isMockEnabledByDefault(): boolean {
  const raw = process.env["INGEST_MOCK_ENABLED"];
  if (raw !== undefined && raw.trim().length > 0) {
    return raw.trim().toLowerCase() === "true";
  }
  return process.env["NODE_ENV"] !== "production";
}

export function createMockSeedAdapter(): SourceAdapter {
  const compliance: SourceCompliance = {
    termsUrl: null,
    respectsRobotsTxt: false,
    requiresOptIn: false,
    minIntervalMs: 0,
  };

  return {
    id: "mock-seed",
    kind: "ats-api",
    displayName: "로컬 시드 데이터 (개발 전용)",
    compliance,

    isEnabled(): boolean {
      return isMockEnabledByDefault();
    },

    disabledReason(): string | null {
      if (isMockEnabledByDefault()) {
        return null;
      }
      return process.env["NODE_ENV"] === "production"
        ? "Mock seed adapter is disabled in production unless INGEST_MOCK_ENABLED=true."
        : "INGEST_MOCK_ENABLED is not true.";
    },

    async search(query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (!isMockEnabledByDefault()) {
        return { postings: [], errors: [] };
      }

      const seedInput = JSON.stringify({
        jobFamily: query.jobFamily ?? null,
        roles: [...query.roles].sort(),
        regions: [...query.regions].sort(),
        companySizes: [...query.companySizes].sort(),
      });
      const rng = mulberry32(djb2(seedInput));
      const count = Math.min(ctx.maxResults, 12 + Math.floor(rng() * 6)); // 12-17 postings

      const roles = query.roles.length > 0 ? query.roles : ([undefined] as const);
      const regions = query.regions.length > 0 ? query.regions : (["SEOUL"] as const);
      const employmentType = query.employmentTypes[0] ?? "FULL_TIME";
      const employmentTypeText = employmentType === "FULL_TIME" ? "정규직" : employmentType;

      const postings = Array.from({ length: count }, (_, index) => {
        const role = pick(rng, roles);
        const region = pick(rng, regions);
        const company = pick(rng, MOCK_COMPANIES);
        const daysAgo = Math.floor(rng() * 20);
        const postedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
        const isRolling = rng() < 0.2;
        const closesAt = isRolling ? null : new Date(Date.now() + Math.floor(rng() * 30) * 24 * 60 * 60 * 1000);

        // Overlap the mock tech stack with the criteria's tech stack about
        // 60% of the time per requested tech, so scoring has real matches
        // and real gaps instead of always-zero or always-100 postings.
        const overlapping = query.techStack.filter(() => rng() < 0.6);
        const extra = Array.from({ length: 1 + Math.floor(rng() * 2) }, () => pick(rng, MOCK_TECH_POOL));
        const techMentions = [...new Set([...overlapping, ...extra])];

        const title = `${roleLabel(role)} (${index % 5 === 0 ? "신입/경력" : "신입"})`;
        const extractableText = [title, company, techMentions.join(" "), "함께 성장할 팀원을 찾습니다."].join(" ");

        return {
          sourceKey: `mock-${djb2(seedInput)}-${index}`,
          title,
          companyName: company,
          url: `https://example-jobs.invalid/mock/${djb2(seedInput)}/${index}`,
          regionText: region === "REMOTE" ? "재택" : REGION_LABELS[region],
          employmentTypeText,
          experienceText: index % 5 === 0 ? "신입/경력 3년 이하" : "신입",
          salaryText: rng() < 0.5 ? "회사 내규에 따름" : `${3000 + Math.floor(rng() * 10) * 100}만원 이상`,
          jobCategoryText: roleLabel(role),
          employeeCount: 30 + Math.floor(rng() * 2000),
          isPublicSector: false,
          isForeignCompany: false,
          postedAt,
          closesAt,
          extractableText,
        };
      });

      return { postings, errors: [] };
    },
  };
}
