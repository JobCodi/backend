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
 * Greenhouse public job-board JSON adapter (`ats-api`).
 *
 * `boards-api.greenhouse.io` is the same unauthenticated, documented
 * endpoint companies use to embed their own postings — consuming it is not
 * crawling (ingestion.md §3.1). Which company boards to read is entirely
 * operator-curated config (`config/ats-boards.json`); this module never
 * hardcodes a board slug. With an empty board list the adapter reports
 * itself disabled and makes no request.
 */

const TERMS_URL = "https://www.greenhouse.io/privacy-policy";

interface GreenhouseJob {
  readonly id?: unknown;
  readonly title?: unknown;
  readonly absolute_url?: unknown;
  readonly location?: { readonly name?: unknown };
  readonly updated_at?: unknown;
  readonly content?: unknown;
  readonly departments?: readonly { readonly name?: unknown }[];
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function mapItem(job: unknown, company: string): RawPosting | null {
  if (!isRecord(job)) {
    return null;
  }
  const record = job as GreenhouseJob;
  const id = record.id !== undefined ? String(record.id) : null;
  const title = asString(record.title);
  const url = asString(record.absolute_url);
  if (id === null || title === null || url === null) {
    return null;
  }
  const department = Array.isArray(record.departments)
    ? asString(record.departments[0]?.name)
    : null;

  return {
    sourceKey: `${company}:${id}`,
    title,
    companyName: company,
    url,
    regionText: asString(record.location?.name),
    employmentTypeText: null,
    experienceText: null,
    salaryText: null,
    jobCategoryText: department,
    employeeCount: null,
    isPublicSector: false,
    isForeignCompany: false,
    postedAt: asString(record.updated_at) !== null ? new Date(String(record.updated_at)) : null,
    closesAt: null,
    extractableText: [title, department, asString(record.content)].filter((v): v is string => v !== null).join(" "),
  };
}

export interface GreenhouseAdapterOptions {
  /** Operator-curated board slugs, e.g. `["examplecorp"]`. Never hardcoded. */
  readonly boards: readonly string[];
  readonly fetchImpl?: FetchLike;
}

export function createGreenhouseAdapter(options: GreenhouseAdapterOptions): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const boards = options.boards.filter((board) => board.trim().length > 0);

  const compliance: SourceCompliance = {
    termsUrl: TERMS_URL,
    respectsRobotsTxt: false,
    requiresOptIn: false,
    minIntervalMs: 500,
  };

  return {
    id: "greenhouse",
    kind: "ats-api",
    displayName: "Greenhouse 공개 채용 게시판",
    compliance,

    isEnabled(): boolean {
      return boards.length > 0;
    },

    disabledReason(): string | null {
      return boards.length > 0 ? null : "No boards configured in config/ats-boards.json.";
    },

    async search(_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (boards.length === 0) {
        return { postings: [], errors: [] };
      }

      const postings: RawPosting[] = [];
      const errors: IngestionError[] = [];

      for (const board of boards) {
        const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`;
        const result = await fetchJson(url, ctx, fetchImpl);
        if (!result.ok) {
          errors.push(result.error);
          continue;
        }
        const body = result.data;
        const jobs = isRecord(body) && Array.isArray(body["jobs"]) ? (body["jobs"] as readonly unknown[]) : [];
        for (const job of jobs.slice(0, ctx.maxResults)) {
          const mapped = mapItem(job, board);
          if (mapped === null) {
            errors.push({ stage: "normalize", message: "Skipped a job with an unexpected shape.", url });
            continue;
          }
          postings.push(mapped);
        }
      }

      return { postings, errors };
    },
  };
}
