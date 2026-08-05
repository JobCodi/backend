import type { SourceAdapter, FetchContext, IngestionError, NormalizedQuery } from "../../job-mcp/types.js";
import type { SourceSearchResult } from "../../job-mcp/types.js";
import { DomainRateLimiter } from "../../job-mcp/crawl/rate-limiter.js";
import { RobotsCache } from "../../job-mcp/crawl/robots-cache.js";
import { isPathAllowed } from "../../job-mcp/crawl/robots.js";
import type { FetchLike } from "../../job-mcp/adapters/http-utils.js";
import type { CrawlSite } from "./entities/crawl-site.entity";
import { BuiltinCrawlPluginRegistry } from "./plugins/builtin-crawl-plugin.registry";

export class ConfiguredSiteAdapterFactory {
  constructor(
    private readonly plugins: BuiltinCrawlPluginRegistry,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  createFor(sites: readonly CrawlSite[]): readonly SourceAdapter[] {
    return sites
      .filter((site) => site.status === "active")
      .flatMap((site) => {
        const plugin = this.plugins.get(site.pluginId);
        if (plugin === null) {
          return [];
        }
        const entryUrls = site.entryUrls.getItems().filter((entry) => entry.enabled);
        const robotsCache = new RobotsCache("JobCodiBot", this.fetchImpl);
        const limiter = new DomainRateLimiter(site.minIntervalMs);
        const adapter: SourceAdapter = {
          id: site.sourceId,
          kind: "html-crawl",
          displayName: site.displayName,
          compliance: { termsUrl: site.termsUrl, respectsRobotsTxt: true, requiresOptIn: true, minIntervalMs: site.minIntervalMs },
          isEnabled: () => true,
          disabledReason: () => null,
          search: async (_query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult> => {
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
                const response = await this.fetchImpl(entry.url, { signal: ctx.signal, headers: { "User-Agent": ctx.userAgent } });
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
