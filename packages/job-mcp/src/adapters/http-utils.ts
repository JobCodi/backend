import type { FetchContext, IngestionError } from "../types.js";

export type FetchLike = typeof fetch;

/**
 * Minimal JSON GET helper shared by the official-API and ATS adapters.
 * Never throws — collection failures for a single source must not abort
 * the whole run (ingestion.md §10), so callers get a discriminated result
 * back instead of a rejected promise.
 */
export async function fetchJson(
  url: string,
  ctx: FetchContext,
  fetchImpl: FetchLike = fetch,
  init: RequestInit = {},
): Promise<{ readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: IngestionError }> {
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: ctx.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": ctx.userAgent,
        ...init.headers,
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: {
          stage: "fetch",
          message: `Upstream responded with HTTP ${response.status}.`,
          url,
        },
      };
    }

    const data: unknown = await response.json();
    return { ok: true, data };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Unknown fetch failure.";
    return { ok: false, error: { stage: "fetch", message, url } };
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
