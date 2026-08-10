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

function config(values: { readonly enabled: boolean; readonly allowlist?: string }) {
  return {
    get: (key: string) => {
      if (key === "INGEST_HTML_CRAWL_ENABLED") {
        return values.enabled;
      }
      if (key === "INGEST_HTML_CRAWL_ALLOWLIST") {
        return values.allowlist ?? "";
      }
      throw new Error(`Unexpected configuration key: ${key}`);
    },
  } as never;
}

function withEntryUrls(...urls: readonly string[]) {
  return {
    ...site,
    entryUrls: {
      getItems: () => urls.map((url) => ({ url, hostname: new URL(url).hostname, enabled: true })),
    },
  };
}

function ctx() {
  return { signal: new AbortController().signal, maxResults: 10, userAgent: "JobCodiBot/test" };
}

describe("ConfiguredSiteAdapterFactory", () => {
  it("skips only a robots-disallowed entry URL without requesting its HTML", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("User-agent: *\nDisallow: /jobs", { status: 200 }));
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), config({ enabled: true, allowlist: "careers.example.com" }));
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
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), config({ enabled: false, allowlist: "careers.example.com" }));
    const [adapter] = factory.createFor([site] as never);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("INGEST_HTML_CRAWL_ENABLED");
  });

  it.each([undefined, "", "   "])("keeps a registered site disabled when the hostname allowlist is missing or empty (%s)", (allowlist) => {
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), config({ enabled: true, allowlist }));
    const [adapter] = factory.createFor([site] as never);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("INGEST_HTML_CRAWL_ALLOWLIST");
  });

  it("normalizes allowlist hostname case and whitespace", () => {
    const factory = new ConfiguredSiteAdapterFactory(new BuiltinCrawlPluginRegistry(), config({ enabled: true, allowlist: "  CAREERS.EXAMPLE.COM  " }));
    const [adapter] = factory.createFor([site] as never);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(true);
    expect(adapter.disabledReason()).toBeNull();
  });

  it("enables a registered site when every entry URL hostname is allowlisted", () => {
    const multipleUrlSite = withEntryUrls("https://careers.example.com/jobs", "https://jobs.example.org/openings");
    const factory = new ConfiguredSiteAdapterFactory(
      new BuiltinCrawlPluginRegistry(),
      config({ enabled: true, allowlist: "jobs.example.org, careers.example.com" }),
    );
    const [adapter] = factory.createFor([multipleUrlSite] as never);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(true);
    expect(adapter.disabledReason()).toBeNull();
  });

  it("keeps a registered site disabled when any entry URL hostname is not allowlisted", async () => {
    const multipleUrlSite = withEntryUrls("https://careers.example.com/jobs", "https://blocked.example.org/openings");
    const fetchImpl = vi.fn();
    const factory = new ConfiguredSiteAdapterFactory(
      new BuiltinCrawlPluginRegistry(),
      config({ enabled: true, allowlist: "careers.example.com" }),
    );
    const [adapter] = factory.createFor([multipleUrlSite] as never, fetchImpl);
    if (adapter === undefined) {
      throw new Error("Expected an active site adapter.");
    }

    expect(adapter.isEnabled()).toBe(false);
    expect(adapter.disabledReason()).toContain("INGEST_HTML_CRAWL_ALLOWLIST");
    await expect(adapter.search({ roles: [], companySizes: [], regions: [], employmentTypes: [], techStack: [], keywords: [], excludeKeywords: [] }, ctx())).resolves.toEqual({ postings: [], errors: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
