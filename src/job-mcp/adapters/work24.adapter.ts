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
 * 고용24(워크넷) 채용정보 Open API adapter (`official-api`).
 *
 * Activation is key-only, per ingestion.md §3: the adapter self-reports
 * `enabled: false` whenever `INGEST_WORK24_API_KEY` is blank, and never
 * makes a network call in that state. Field names below follow the public
 * Work-Net wanted-job Open API shape; verify against the live API contract
 * before relying on this in production — a schema mismatch on any single
 * item is skipped and recorded in `errors`, never allowed to fail the run
 * (ingestion.md §10).
 */

const BASE_URL = "https://www.work24.go.kr/cm/openApi/call/wk/callOpenApiSvcInfo210L01.do";
const TERMS_URL = "https://www.work24.go.kr/cm/main.do";

interface Work24RawItem {
  readonly wantedAuthNo?: unknown;
  readonly title?: unknown;
  readonly company?: unknown;
  readonly region?: unknown;
  readonly empTpNm?: unknown;
  readonly minEdubg?: unknown;
  readonly sal?: unknown;
  readonly salTpNm?: unknown;
  readonly regDt?: unknown;
  readonly closeDt?: unknown;
  readonly jobsCd?: unknown;
  readonly infoSvc?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function parseWork24Date(value: unknown): Date | null {
  const text = asString(value);
  if (text === null) {
    return null;
  }
  // Work-Net dates are typically "YYYYMMDD".
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (match === null) {
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const [, y, m, d] = match;
  const parsed = new Date(`${y}-${m}-${d}T00:00:00+09:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function mapItem(item: unknown): { readonly key: string; readonly raw: import("../../contracts/index.js").RawPosting } | null {
  if (!isRecord(item)) {
    return null;
  }
  const record = item as Work24RawItem;
  const key = asString(record.wantedAuthNo);
  const title = asString(record.title);
  const company = asString(record.company);
  if (key === null || title === null || company === null) {
    return null;
  }

  return {
    key,
    raw: {
      sourceKey: key,
      title,
      companyName: company,
      url: `https://www.work24.go.kr/wk/a/b/1200/retrieveDtlEmpSrchList.do?wantedAuthNo=${encodeURIComponent(key)}`,
      regionText: asString(record.region),
      employmentTypeText: asString(record.empTpNm),
      experienceText: asString(record.minEdubg),
      salaryText: [asString(record.salTpNm), asString(record.sal)].filter((v) => v !== null).join(" ") || null,
      jobCategoryText: asString(record.jobsCd),
      employeeCount: null,
      isPublicSector: true,
      isForeignCompany: false,
      postedAt: parseWork24Date(record.regDt),
      closesAt: parseWork24Date(record.closeDt),
      extractableText: [title, asString(record.infoSvc)].filter((v): v is string => v !== null).join(" "),
    },
  };
}

export interface Work24AdapterOptions {
  readonly fetchImpl?: FetchLike;
}

export function createWork24Adapter(options: Work24AdapterOptions = {}): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;

  const compliance: SourceCompliance = {
    termsUrl: TERMS_URL,
    respectsRobotsTxt: false,
    requiresOptIn: false,
    minIntervalMs: 200,
  };

  function apiKey(): string | null {
    const value = process.env["INGEST_WORK24_API_KEY"];
    return value !== undefined && value.trim().length > 0 ? value.trim() : null;
  }

  return {
    id: "work24",
    kind: "official-api",
    displayName: "고용24 채용정보",
    compliance,

    isEnabled(): boolean {
      return apiKey() !== null;
    },

    disabledReason(): string | null {
      return apiKey() === null ? "INGEST_WORK24_API_KEY is not set." : null;
    },

    retrievalProjection(query: NormalizedQuery) {
      return {
        searchTerms: sourceQueryTerms(query),
        regions: query.regions,
      };
    },

    async search(query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      const key = apiKey();
      if (key === null) {
        return { postings: [], errors: [] };
      }

      const params = new URLSearchParams({
        authKey: key,
        callTp: "L",
        returnType: "JSON",
        startPage: "1",
        display: String(Math.min(ctx.maxResults, 100)),
      });
      const terms = sourceQueryTerms(query);
      if (terms.length > 0) {
        params.set("keyword", terms.join(" "));
      }
      if (query.regions.length > 0) {
        params.set("region", query.regions.join(","));
      }

      const result = await fetchJson(`${BASE_URL}?${params.toString()}`, ctx, fetchImpl);
      if (!result.ok) {
        return { postings: [], errors: [result.error] };
      }

      const body = result.data;
      const list =
        isRecord(body) && isRecord(body["wanted"]) && Array.isArray(body["wanted"]["list"])
          ? (body["wanted"]["list"] as readonly unknown[])
          : [];

      const errors: IngestionError[] = [];
      const postings = [];
      for (const item of list) {
        const mapped = mapItem(item);
        if (mapped === null) {
          errors.push({ stage: "normalize", message: "Skipped an item with an unexpected shape." });
          continue;
        }
        postings.push(mapped.raw);
      }

      return { postings, errors };
    },
  };
}
