/**
 * Per-domain token-bucket-of-one rate limiter (ingestion.md §4 step 5).
 * Pure function is exported separately so tests don't need real timers.
 */
export function nextAllowedTime(
  lastRequestAt: number | undefined,
  now: number,
  minIntervalMs: number,
): number {
  if (lastRequestAt === undefined) {
    return now;
  }
  return Math.max(now, lastRequestAt + minIntervalMs);
}

export class DomainRateLimiter {
  readonly #lastRequestAt = new Map<string, number>();
  readonly #minIntervalMs: number;

  constructor(minIntervalMs: number) {
    this.#minIntervalMs = minIntervalMs;
  }

  /** Resolves once it is this domain's turn, then records the request time. */
  async acquire(domain: string, now: () => number = Date.now): Promise<void> {
    const allowedAt = nextAllowedTime(this.#lastRequestAt.get(domain), now(), this.#minIntervalMs);
    const waitMs = allowedAt - now();
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    this.#lastRequestAt.set(domain, allowedAt);
  }
}
