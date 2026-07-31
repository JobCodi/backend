import type { FetchLike } from "../adapters/http-utils.js";
import { parseRobotsTxt, type RobotsGroup, selectGroup } from "./robots.js";

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export interface RobotsLookup {
  /** `null` means "fetch failed" — callers must skip the domain conservatively (ingestion.md §4.1). */
  readonly group: RobotsGroup | null;
  readonly fetchFailed: boolean;
}

interface CacheEntry {
  readonly lookup: RobotsLookup;
  readonly expiresAt: number;
}

/** In-memory robots.txt cache with a 6h TTL, per ingestion.md §4.1. */
export class RobotsCache {
  readonly #cache = new Map<string, CacheEntry>();
  readonly #fetchImpl: FetchLike;
  readonly #userAgent: string;
  readonly #ttlMs: number;

  constructor(userAgent: string, fetchImpl: FetchLike = fetch, ttlMs: number = SIX_HOURS_MS) {
    this.#userAgent = userAgent;
    this.#fetchImpl = fetchImpl;
    this.#ttlMs = ttlMs;
  }

  async lookup(domain: string, now: () => number = Date.now): Promise<RobotsLookup> {
    const cached = this.#cache.get(domain);
    if (cached !== undefined && cached.expiresAt > now()) {
      return cached.lookup;
    }

    let result: RobotsLookup;
    try {
      const response = await this.#fetchImpl(`https://${domain}/robots.txt`, {
        headers: { "User-Agent": this.#userAgent },
      });
      if (!response.ok) {
        // Conservative: treat a non-2xx robots.txt fetch as a failure, not "no rules".
        result = { group: null, fetchFailed: true };
      } else {
        const text = await response.text();
        const groups = parseRobotsTxt(text);
        result = { group: selectGroup(groups, this.#userAgent), fetchFailed: false };
      }
    } catch {
      result = { group: null, fetchFailed: true };
    }

    this.#cache.set(domain, { lookup: result, expiresAt: now() + this.#ttlMs });
    return result;
  }
}
