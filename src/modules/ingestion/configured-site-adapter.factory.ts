import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { SourceAdapter, FetchContext, IngestionError, NormalizedQuery } from "../../job-mcp/types";
import type { SourceSearchResult } from "../../job-mcp/types";
import { DomainRateLimiter } from "../../job-mcp/crawl/rate-limiter";
import { RobotsCache } from "../../job-mcp/crawl/robots-cache";
import { isPathAllowed } from "../../job-mcp/crawl/robots";
import type { FetchLike } from "../../job-mcp/adapters/http-utils";
import type { EnvConfig } from "../../config/env.schema";
import type { CrawlSite } from "./entities/crawl-site.entity";
import { BuiltinCrawlPluginRegistry } from "./plugins/builtin-crawl-plugin.registry";

function parseHostnameAllowlist(value: string): ReadonlySet<string> {
  return new Set(
    value
      .split(",")
      .map((hostname) => hostname.trim().toLowerCase())
      .filter((hostname) => hostname.length > 0),
  );
}

@Injectable()
export class ConfiguredSiteAdapterFactory {
  constructor(
    private readonly plugins: BuiltinCrawlPluginRegistry,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  createFor(sites: readonly CrawlSite[], fetchImpl: FetchLike = fetch): readonly SourceAdapter[] {
    const crawlEnabled = this.configService.get("INGEST_HTML_CRAWL_ENABLED", { infer: true });
    const hostnameAllowlist = parseHostnameAllowlist(this.configService.get("INGEST_HTML_CRAWL_ALLOWLIST", { infer: true }));
    return sites
      .filter((site) => site.status === "active")
      .flatMap((site) => {
        const plugin = this.plugins.get(site.pluginId);
        if (plugin === null) {
          return [];
        }
        const entryUrls = site.entryUrls.getItems().filter((entry) => entry.enabled);
        const hostnamesAllowed = entryUrls.length > 0 && entryUrls.every((entry) => hostnameAllowlist.has(entry.hostname.trim().toLowerCase()));
        const enabled = crawlEnabled && hostnamesAllowed;
        const robotsCache = new RobotsCache("JobCodiBot", fetchImpl);
        const limiter = new DomainRateLimiter(site.minIntervalMs);
        const adapter: SourceAdapter = {
          id: site.sourceId,
          kind: "html-crawl",
          displayName: site.displayName,
          compliance: { termsUrl: site.termsUrl, respectsRobotsTxt: true, requiresOptIn: true, minIntervalMs: site.minIntervalMs },
          isEnabled: () => enabled,
          disabledReason: () => {
            if (!crawlEnabled) {
              return "INGEST_HTML_CRAWL_ENABLED is not true.";
            }
            return hostnamesAllowed ? null : "One or more entry URL hostnames are not in INGEST_HTML_CRAWL_ALLOWLIST.";
          },
          search: async (_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> => {
            if (!enabled) {
              return { postings: [], errors: [] };
            }
            const postings = [];
            const errors: IngestionError[] = [];
            for (const entry of entryUrls) {
              const entryUrl = new URL(entry.url);
              const pluginIssue = plugin.validateEntryUrl(entryUrl, site.pluginConfig);
              if (pluginIssue !== null) {
                errors.push({ stage: "validate", message: pluginIssue, url: entry.url });
                continue;
              }
              const robots = await robotsCache.lookup(entry.hostname);
              if (robots.fetchFailed || !isPathAllowed(robots.group, entryUrl.pathname)) {
                errors.push({ stage: "robots", message: robots.fetchFailed ? "robots.txt fetch failed; skipping URL conservatively." : "robots.txt disallows the crawl target path.", url: entry.url });
                continue;
              }
              await limiter.acquire(entry.hostname);
              try {
                const response = await fetchImpl(entry.url, { signal: ctx.signal, headers: { "User-Agent": ctx.userAgent } });
                if (!response.ok) {
                  errors.push({ stage: "fetch", message: `HTTP ${response.status}`, url: entry.url });
                  continue;
                }
                postings.push(...plugin.extract(await response.text(), { siteId: site.id, sourceId: site.sourceId, entryUrl: entry.url, fetchContext: ctx }, site.pluginConfig).slice(0, ctx.maxResults));
              } catch (cause) {
                errors.push({ stage: "fetch", message: cause instanceof Error ? cause.message : "Unknown crawl failure.", url: entry.url });
              }
            }
            return { postings, errors };
          },
        };
        return [adapter];
      });
  }
}
