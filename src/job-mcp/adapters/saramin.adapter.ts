import type {
  FetchContext,
  IngestionError,
  NormalizedQuery,
  SourceAdapter,
  SourceCompliance,
  SourceSearchResult,
} from "../types.js";
import { sourceQueryTerms } from "../../contracts/index.js";
import { type FetchLike, fetchJson, isRecord } from "./http-utils.js";

/**
 * 사람인 오픈 API adapter (`official-api`).
 *
 * Activation is key-only, per ingestion.md §3: self-reports `enabled: false`
 * whenever `INGEST_SARAMIN_API_KEY` is blank, and never calls the network in
 * that state. Field names follow the public Saramin `job-search` Open API
 * response shape (`jobs.job[]`); verify against the live contract before
 * production use. Per-item schema drift is skipped and recorded, never
 * fails the whole run (ingestion.md §10).
 */

const BASE_URL = "https://oapi.saramin.co.kr/job-search";
const TERMS_URL = "https://oapi.saramin.co.kr/guide";

interface SaraminJobItem {
  readonly id?: unknown;
  readonly position?: {
    readonly title?: unknown;
    readonly location?: { readonly name?: unknown };
    readonly "job-type"?: { readonly name?: unknown };
    readonly "experience-level"?: { readonly name?: unknown };
    readonly "job-category"?: { readonly name?: unknown };
  };
  readonly company?: { readonly detail?: { readonly name?: unknown } };
  readonly salary?: { readonly name?: unknown };
  readonly url?: unknown;
  readonly posting_date?: unknown;
  readonly expiration_date?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function parseEpochSeconds(value: unknown): Date | null {
  const text = asString(value) ?? (typeof value === "number" ? String(value) : null);
  if (text === null) {
    return null;
  }
  const seconds = Number.parseInt(text, 10);
  if (Number.isNaN(seconds) || seconds <= 0) {
    return null;
  }
  return new Date(seconds * 1000);
}

function mapItem(item: unknown): import("../../contracts/index.js").RawPosting | null {
  if (!isRecord(item)) {
    return null;
  }
  const record = item as SaraminJobItem;
  const key = asString(record.id);
  const title = asString(record.position?.title);
  const company = asString(record.company?.detail?.name);
  const url = asString(record.url);
  if (key === null || title === null || company === null || url === null) {
    return null;
  }

  return {
    sourceKey: key,
    title,
    companyName: company,
    url,
    regionText: asString(record.position?.location?.name),
    employmentTypeText: asString(record.position?.["job-type"]?.name),
    experienceText: asString(record.position?.["experience-level"]?.name),
    salaryText: asString(record.salary?.name),
    jobCategoryText: asString(record.position?.["job-category"]?.name),
    employeeCount: null,
    isPublicSector: false,
    isForeignCompany: false,
    postedAt: parseEpochSeconds(record.posting_date),
    closesAt: parseEpochSeconds(record.expiration_date),
    extractableText: [title, asString(record.position?.["job-category"]?.name)]
      .filter((v): v is string => v !== null)
      .join(" "),
  };
}

export interface SaraminAdapterOptions {
  readonly fetchImpl?: FetchLike;
}

export function createSaraminAdapter(options: SaraminAdapterOptions = {}): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;

  const compliance: SourceCompliance = {
    termsUrl: TERMS_URL,
    respectsRobotsTxt: false,
    requiresOptIn: false,
    minIntervalMs: 200,
  };

  function apiKey(): string | null {
    const value = process.env["INGEST_SARAMIN_API_KEY"];
    return value !== undefined && value.trim().length > 0 ? value.trim() : null;
  }

  return {
    id: "saramin",
    kind: "official-api",
    displayName: "사람인 오픈 API",
    compliance,

    isEnabled(): boolean {
      return apiKey() !== null;
    },

    disabledReason(): string | null {
      return apiKey() === null ? "INGEST_SARAMIN_API_KEY is not set." : null;
    },

    retrievalProjection(query: NormalizedQuery) {
      return {
        searchTerms: sourceQueryTerms(query),
        regions: [],
      };
    },

    async search(query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      const key = apiKey();
      if (key === null) {
        return { postings: [], errors: [] };
      }

      const params = new URLSearchParams({
        "access-key": key,
        count: String(Math.min(ctx.maxResults, 110)),
      });
      const terms = sourceQueryTerms(query);
      if (terms.length > 0) {
        params.set("keywords", terms.join(","));
      }

      const result = await fetchJson(`${BASE_URL}?${params.toString()}`, ctx, fetchImpl);
      if (!result.ok) {
        return { postings: [], errors: [result.error] };
      }

      const body = result.data;
      const list =
        isRecord(body) && isRecord(body["jobs"]) && Array.isArray(body["jobs"]["job"])
          ? (body["jobs"]["job"] as readonly unknown[])
          : [];

      const errors: IngestionError[] = [];
      const postings = [];
      for (const item of list) {
        const mapped = mapItem(item);
        if (mapped === null) {
          errors.push({ stage: "normalize", message: "Skipped an item with an unexpected shape." });
          continue;
        }
        postings.push(mapped);
      }

      return { postings, errors };
    },
  };
}
