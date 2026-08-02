import type { RawPosting } from "../../../contracts/src/index.js";
import type {
  FetchContext,
  IngestionError,
  NormalizedQuery,
  SourceAdapter,
  SourceCompliance,
  SourceSearchResult,
} from "../types.js";
import { type FetchLike, fetchJson, isRecord } from "./http-utils.js";

/**
 * Lever public postings JSON adapter (`ats-api`).
 *
 * `api.lever.co/v0/postings/<company>` is Lever's documented, unauthenticated
 * public endpoint (ingestion.md §3.1). Company slugs come entirely from
 * operator-curated config (`config/ats-boards.json`); never hardcoded here.
 * With no configured companies, the adapter reports itself disabled.
 */

const TERMS_URL = "https://www.lever.co/privacy/";

interface LeverPosting {
  readonly id?: unknown;
  readonly text?: unknown;
  readonly hostedUrl?: unknown;
  readonly categories?: {
    readonly location?: unknown;
    readonly team?: unknown;
    readonly commitment?: unknown;
  };
  readonly createdAt?: unknown;
  readonly descriptionPlain?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function mapItem(posting: unknown, company: string): RawPosting | null {
  if (!isRecord(posting)) {
    return null;
  }
  const record = posting as LeverPosting;
  const id = asString(record.id);
  const title = asString(record.text);
  const url = asString(record.hostedUrl);
  if (id === null || title === null || url === null) {
    return null;
  }

  return {
    sourceKey: `${company}:${id}`,
    title,
    companyName: company,
    url,
    regionText: asString(record.categories?.location),
    employmentTypeText: asString(record.categories?.commitment),
    experienceText: null,
    salaryText: null,
    jobCategoryText: asString(record.categories?.team),
    employeeCount: null,
    isPublicSector: false,
    isForeignCompany: false,
    postedAt:
      typeof record.createdAt === "number" || asString(record.createdAt) !== null
        ? new Date(Number(record.createdAt))
        : null,
    closesAt: null,
    extractableText: [title, asString(record.categories?.team), asString(record.descriptionPlain)]
      .filter((v): v is string => v !== null)
      .join(" "),
  };
}

export interface LeverAdapterOptions {
  /** Operator-curated company slugs, e.g. `["examplecorp"]`. Never hardcoded. */
  readonly companies: readonly string[];
  readonly fetchImpl?: FetchLike;
}

export function createLeverAdapter(options: LeverAdapterOptions): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const companies = options.companies.filter((company) => company.trim().length > 0);

  const compliance: SourceCompliance = {
    termsUrl: TERMS_URL,
    respectsRobotsTxt: false,
    requiresOptIn: false,
    minIntervalMs: 500,
  };

  return {
    id: "lever",
    kind: "ats-api",
    displayName: "Lever 공개 채용 게시판",
    compliance,

    isEnabled(): boolean {
      return companies.length > 0;
    },

    disabledReason(): string | null {
      return companies.length > 0 ? null : "No companies configured in config/ats-boards.json.";
    },

    async search(_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (companies.length === 0) {
        return { postings: [], errors: [] };
      }

      const postings: RawPosting[] = [];
      const errors: IngestionError[] = [];

      for (const company of companies) {
        const url = `https://api.lever.co/v0/postings/${encodeURIComponent(company)}?mode=json`;
        const result = await fetchJson(url, ctx, fetchImpl);
        if (!result.ok) {
          errors.push(result.error);
          continue;
        }
        const body = result.data;
        const list = Array.isArray(body) ? body : [];
        for (const item of list.slice(0, ctx.maxResults)) {
          const mapped = mapItem(item, company);
          if (mapped === null) {
            errors.push({ stage: "normalize", message: "Skipped a posting with an unexpected shape.", url });
            continue;
          }
          postings.push(mapped);
        }
      }

      return { postings, errors };
    },
  };
}
