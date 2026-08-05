import { describe, expect, it, vi } from "vitest";
import { ConfiguredSiteAdapterFactory } from "../configured-site-adapter.factory.js";
import { BuiltinCrawlPluginRegistry } from "../plugins/builtin-crawl-plugin.registry.js";

const site = {
  id: "site-1",
  sourceId: "site_site-1",
  displayName: "예시 채용",
  pluginId: "generic-static-list",
  pluginConfig: { itemSelector: ".job", titleSelector: ".title", linkSelector: "a", companySelector: ".company" },
  termsUrl: "https://example.com/terms",
  status: "active",
  minIntervalMs: 2000,
  entryUrls: { getItems: () => [{ url: "https://careers.example.com/jobs", hostname: "careers.example.com", enabled: true }] },
};

function ctx() {
  return { signal: new AbortController().signal, maxResults: 10, userAgent: "JobCodiBot/test" };
}

describe("ConfiguredSiteAdapterFactory", () => {
  it("skips only a robots-disallowed entry URL without requesting its HTML", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("User-agent: *\nDisallow: /jobs", { status: 200 }));
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), { get: () => true } as never);
    const [adapter] = factory.createFor([site] as never, fetchImpl);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    const result = await adapter.search({ roles: [], companySizes: [], regions: [], employmentTypes: [], techStack: [], keywords: [], excludeKeywords: [] }, ctx());

    expect(result.postings).toEqual([]);
    expect(result.errors).toEqual([expect.objectContaining({ stage: "robots", url: "https://careers.example.com/jobs" })]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps an active site adapter disabled until the HTML crawl master switch is enabled", () => {
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), { get: () => false } as never);
    const [adapter] = factory.createFor([site] as never);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("INGEST_HTML_CRAWL_ENABLED");
  });
});
