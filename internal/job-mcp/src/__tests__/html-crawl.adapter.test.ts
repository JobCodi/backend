import { afterEach, describe, expect, it, vi } from "vitest";
import { createHtmlCrawlAdapter } from "../adapters/html-crawl.adapter.js";

function ctx() {
  return { signal: new AbortController().signal, maxResults: 50, userAgent: "test" };
}

describe("createHtmlCrawlAdapter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is disabled when the master switch is off, regardless of allowlist", () => {
    vi.stubEnv("INGEST_HTML_CRAWL_ENABLED", "false");
    vi.stubEnv("INGEST_HTML_CRAWL_ALLOWLIST", "example.com");
    const adapter = createHtmlCrawlAdapter();
    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("INGEST_HTML_CRAWL_ENABLED");
  });

  it("is disabled when the allowlist is empty, even with the switch on", () => {
    vi.stubEnv("INGEST_HTML_CRAWL_ENABLED", "true");
    vi.stubEnv("INGEST_HTML_CRAWL_ALLOWLIST", "");
    const adapter = createHtmlCrawlAdapter();
    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("ALLOWLIST");
  });

  it("returns no postings and makes no request when disabled", async () => {
    vi.stubEnv("INGEST_HTML_CRAWL_ENABLED", "false");
    vi.stubEnv("INGEST_HTML_CRAWL_ALLOWLIST", "");
    const fetchImpl = vi.fn();
    const adapter = createHtmlCrawlAdapter({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const result = await adapter.search({ roles: [], companySizes: [], regions: [], employmentTypes: [], techStack: [], keywords: [], excludeKeywords: [] }, ctx());
    expect(result.postings).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips a domain conservatively when robots.txt fetch fails, even with the switch on and allowlisted", async () => {
    vi.stubEnv("INGEST_HTML_CRAWL_ENABLED", "true");
    vi.stubEnv("INGEST_HTML_CRAWL_ALLOWLIST", "example.com");
    const fetchImpl = vi.fn().mockRejectedValue(new Error("network down"));
    const adapter = createHtmlCrawlAdapter({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const result = await adapter.search({ roles: [], companySizes: [], regions: [], employmentTypes: [], techStack: [], keywords: [], excludeKeywords: [] }, ctx());
    expect(result.postings).toEqual([]);
    expect(result.errors.some((e) => e.stage === "robots")).toBe(true);
  });
});
