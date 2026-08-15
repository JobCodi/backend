import type {
  CriteriaQuery,
  JobPosting,
  PageRequest,
  RawPosting,
  RetrievalProjection,
  SourceKind,
  TaxonomyEntry,
  TaxonomyKind,
} from "../contracts/index.js";

/**
 * `NormalizedQuery` is what adapters actually search with. It is the same
 * shape as `CriteriaQuery` from `@jobcodi/contracts` — a fully-formed but
 * still-partial query (every field optional except the arrays, which default
 * to `[]`). Aliased here so adapter code reads naturally against
 * ingestion.md's `SourceAdapter.search(query: NormalizedQuery, ...)` signature.
 */
export type NormalizedQuery = CriteriaQuery;

/** Compliance metadata surfaced to operators via `GET /ingestion/sources`. */
export interface SourceCompliance {
  /** Terms-of-service URL so operators can verify compliance themselves. */
  readonly termsUrl: string | null;
  /** Whether robots.txt must be honored. Always true for html-crawl. */
  readonly respectsRobotsTxt: boolean;
  /** Whether an operator must explicitly opt in before this source runs. */
  readonly requiresOptIn: boolean;
  /** Minimum interval between requests to the same domain, in ms. */
  readonly minIntervalMs: number;
}

/** A single collection error. Never carries response bodies (data-model.md). */
export interface IngestionError {
  readonly stage: string;
  readonly message: string;
  readonly url?: string;
}

/** Per-request context an adapter's `search()` receives. */
export interface FetchContext {
  /** Aborts the request past the source timeout (ingestion.md §10 — 15s). */
  readonly signal: AbortSignal;
  /** Soft cap on postings a single adapter call should return. */
  readonly maxResults: number;
  /** User-Agent to send, including a contact URL (ingestion.md §4.1). */
  readonly userAgent: string;
}

export interface SourceSearchResult {
  readonly postings: readonly RawPosting[];
  readonly errors: readonly IngestionError[];
}

/**
 * Every ingestion source — official API, ATS public JSON, or opt-in HTML
 * crawler — implements this interface identically. The pipeline never
 * branches on `kind` (ingestion.md §2).
 */
export interface SourceAdapter {
  readonly id: string;
  readonly kind: SourceKind;
  readonly displayName: string;
  readonly compliance: SourceCompliance;

  /** Config-only activation check. Never touches the network. */
  isEnabled(): boolean;

  /** Human-readable reason the adapter is disabled, or null when enabled. */
  disabledReason(): string | null;

  /** Public-safe subset of the query that this adapter sends to its source. */
  retrievalProjection?(query: NormalizedQuery): RetrievalProjection;

  search(query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult>;
}

/**
 * Read-side port that `src/job-mcp`'s MCP server calls against.
 * `src/job-mcp` never imports MikroORM — root `src` implements this
 * port over Postgres and injects it through TypeMCP's `InstanceResolver`
 * (overview.md §3.2).
 */
export interface JobSearchResult {
  readonly items: readonly JobPosting[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface JobQueryPort {
  count(query: CriteriaQuery): Promise<number>;
  search(query: CriteriaQuery, page: PageRequest): Promise<JobSearchResult>;
  get(id: string): Promise<JobPosting | null>;
  taxonomy(kind: TaxonomyKind): Promise<readonly TaxonomyEntry[]>;
}

export function isJobQueryPort(value: unknown): value is JobQueryPort {
  return (
    typeof value === "object" &&
    value !== null &&
    "count" in value &&
    typeof (value as { count: unknown }).count === "function" &&
    "search" in value &&
    typeof (value as { search: unknown }).search === "function" &&
    "get" in value &&
    typeof (value as { get: unknown }).get === "function" &&
    "taxonomy" in value &&
    typeof (value as { taxonomy: unknown }).taxonomy === "function"
  );
}

/** Public-safe adapter status, as returned by `GET /ingestion/sources`. */
export interface SourceStatus {
  readonly id: string;
  readonly kind: SourceKind;
  readonly displayName: string;
  readonly enabled: boolean;
  readonly disabledReason: string | null;
  readonly compliance: SourceCompliance;
}

export function describeSource(adapter: SourceAdapter): SourceStatus {
  return {
    id: adapter.id,
    kind: adapter.kind,
    displayName: adapter.displayName,
    enabled: adapter.isEnabled(),
    disabledReason: adapter.disabledReason(),
    compliance: adapter.compliance,
  };
}
