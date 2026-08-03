import type { FetchContext, IngestionError, NormalizedQuery, SourceAdapter, SourceCompliance, SourceSearchResult } from "../types.js";
import { DomainRateLimiter } from "../crawl/rate-limiter.js";
import { RobotsCache } from "../crawl/robots-cache.js";
import { isDomainFullyDisallowed, isPathAllowed } from "../crawl/robots.js";
import type { FetchLike } from "./http-utils.js";

/**
 * Opt-in HTML crawler adapter (`html-crawl`).
 *
 * Per ingestion.md §1 and §4, this is off by default and stays off unless
 * BOTH `INGEST_HTML_CRAWL_ENABLED=true` AND at least one domain is present
 * in `INGEST_HTML_CRAWL_ALLOWLIST`. No domain is ever hardcoded here —
 * choosing what to crawl (and confirming that's compliant with the target
 * site's terms) is entirely the operator's responsibility.
 *
 * This adapter implements and unit-tests the required guard chain (master
 * switch → allowlist → robots.txt → rate limit), which is the
 * compliance-critical part. It intentionally does NOT ship a generic HTML
 * page scraper: extracting postings from an arbitrary site's markup needs
 * site-specific selectors that don't exist for any domain we're allowed to
 * name in this codebase. Operators wiring in a real target should supply an
 * `extractPostings` implementation for that domain; until one is provided,
 * the adapter passes every compliance gate and then reports zero postings
 * rather than guessing at page structure.
 */

export interface HtmlCrawlExtractor {
  readonly domain: string;
  extract(html: string, pageUrl: string): readonly import("../../../contracts/src/index.js").RawPosting[];
}

export interface HtmlCrawlAdapterOptions {
  readonly fetchImpl?: FetchLike;
  /** Optional operator-supplied per-domain extractors. Defaults to none. */
  readonly extractors?: readonly HtmlCrawlExtractor[];
}

function parseAllowlist(): readonly string[] {
  const raw = process.env["INGEST_HTML_CRAWL_ALLOWLIST"];
  if (raw === undefined || raw.trim().length === 0) {
    return [];
  }
  return raw
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);
}

function isMasterSwitchOn(): boolean {
  return process.env["INGEST_HTML_CRAWL_ENABLED"]?.trim().toLowerCase() === "true";
}

export function createHtmlCrawlAdapter(options: HtmlCrawlAdapterOptions = {}): SourceAdapter {
  const fetchImpl = options.fetchImpl ?? fetch;
  const extractorsByDomain = new Map((options.extractors ?? []).map((e) => [e.domain, e]));

  const userAgent =
    process.env["INGEST_USER_AGENT"] ?? "JobCodiBot/0.1 (+https://jobcodi.example/bot)";
  const minIntervalMs = Number.parseInt(process.env["INGEST_MIN_INTERVAL_MS"] ?? "2000", 10);
  const robotsCache = new RobotsCache(userAgent, fetchImpl);
  const rateLimiter = new DomainRateLimiter(Number.isNaN(minIntervalMs) ? 2000 : minIntervalMs);

  const compliance: SourceCompliance = {
    termsUrl: null,
    respectsRobotsTxt: true,
    requiresOptIn: true,
    minIntervalMs: Number.isNaN(minIntervalMs) ? 2000 : minIntervalMs,
  };

  return {
    id: "html-crawl",
    kind: "html-crawl",
    displayName: "HTML 크롤러",
    compliance,

    isEnabled(): boolean {
      return isMasterSwitchOn() && parseAllowlist().length > 0;
    },

    disabledReason(): string | null {
      if (!isMasterSwitchOn()) {
        return "INGEST_HTML_CRAWL_ENABLED is not true.";
      }
      if (parseAllowlist().length === 0) {
        return "INGEST_HTML_CRAWL_ALLOWLIST is empty.";
      }
      return null;
    },

    async search(_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> {
      if (!isMasterSwitchOn() || parseAllowlist().length === 0) {
        return { postings: [], errors: [] };
      }

      const errors: IngestionError[] = [];
      const postings = [];

      for (const domain of parseAllowlist()) {
        const robots = await robotsCache.lookup(domain);
        if (robots.fetchFailed) {
          errors.push({ stage: "robots", message: "robots.txt fetch failed; skipping domain conservatively.", url: `https://${domain}/robots.txt` });
          continue;
        }
        if (isDomainFullyDisallowed(robots.group)) {
          errors.push({ stage: "robots", message: "robots.txt disallows this domain entirely.", url: `https://${domain}/` });
          continue;
        }

        const extractor = extractorsByDomain.get(domain);
        if (extractor === undefined) {
          errors.push({
            stage: "extract",
            message: "No page extractor configured for this domain; skipping.",
            url: `https://${domain}/`,
          });
          continue;
        }

        if (!isPathAllowed(robots.group, "/")) {
          errors.push({ stage: "robots", message: "robots.txt disallows the crawl target path.", url: `https://${domain}/` });
          continue;
        }

        await rateLimiter.acquire(domain);
        try {
          const response = await fetchImpl(`https://${domain}/`, {
            signal: ctx.signal,
            headers: { "User-Agent": userAgent },
          });
          if (!response.ok) {
            errors.push({ stage: "fetch", message: `HTTP ${response.status}`, url: `https://${domain}/` });
            continue;
          }
          const html = await response.text();
          postings.push(...extractor.extract(html, `https://${domain}/`).slice(0, ctx.maxResults));
        } catch (cause) {
          errors.push({
            stage: "fetch",
            message: cause instanceof Error ? cause.message : "Unknown crawl failure.",
            url: `https://${domain}/`,
          });
        }
      }

      return { postings, errors };
    },
  };
}
