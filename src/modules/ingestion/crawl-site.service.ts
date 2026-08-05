import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { CrawlSite } from "./entities/crawl-site.entity";
import { CrawlSiteEntryUrl } from "./entities/crawl-site-entry-url.entity";
import { BuiltinCrawlPluginRegistry } from "./plugins/builtin-crawl-plugin.registry";

export interface CreateCrawlSiteInput {
  readonly displayName: string;
  readonly pluginId: string;
  readonly pluginConfig: unknown;
  readonly termsUrl: string;
  readonly entryUrls: readonly string[];
  readonly minIntervalMs?: number;
}

function validationError(message: string): Error {
  return new Error(`validation: ${message}`);
}

function stateError(message: string): Error {
  return new Error(`state: ${message}`);
}

@Injectable()
export class CrawlSiteService {
  constructor(
    @InjectRepository(CrawlSite) private readonly siteRepo: EntityRepository<CrawlSite>,
    private readonly plugins: BuiltinCrawlPluginRegistry,
  ) {}

  async list(): Promise<readonly CrawlSite[]> {
    return this.siteRepo.find({}, { populate: ["entryUrls"] });
  }

  async findById(id: string): Promise<CrawlSite | null> {
    return this.siteRepo.findOne({ id }, { populate: ["entryUrls"] });
  }

  async create(input: CreateCrawlSiteInput): Promise<CrawlSite> {
    const plugin = this.plugins.get(input.pluginId);
    if (plugin === null) {
      throw validationError("Unknown plugin ID.");
    }
    const config = plugin.configSchema.safeParse(input.pluginConfig);
    if (!config.success) {
      throw validationError("Plugin configuration is invalid.");
    }
    if (input.displayName.trim().length === 0 || input.entryUrls.length === 0) {
      throw validationError("Display name and at least one entry URL are required.");
    }
    const termsUrl = this.parseHttpsUrl(input.termsUrl, plugin, config.data);
    const minIntervalMs = input.minIntervalMs ?? 2_000;
    if (minIntervalMs < 2_000) {
      throw validationError("Minimum interval must be at least 2000ms.");
    }

    const site = new CrawlSite();
    site.displayName = input.displayName.trim();
    site.pluginId = plugin.id;
    site.pluginConfig = config.data;
    site.termsUrl = termsUrl.toString();
    site.minIntervalMs = minIntervalMs;
    for (const value of input.entryUrls) {
      const url = this.parseHttpsUrl(value, plugin, config.data);
      const entry = new CrawlSiteEntryUrl();
      entry.site = site;
      entry.url = url.toString();
      entry.hostname = url.hostname;
      site.entryUrls.add(entry);
    }
    await this.siteRepo.getEntityManager().persistAndFlush(site);
    return site;
  }

  async submitForReview(site: CrawlSite): Promise<void> {
    if (site.status !== "draft") {
      throw stateError("Only draft sites can be submitted for review.");
    }
    site.status = "pending_review";
    await this.siteRepo.getEntityManager().flush();
  }

  async approve(site: CrawlSite, approvedBy: string): Promise<void> {
    if (site.status !== "pending_review") {
      throw stateError("Only pending review sites can be approved.");
    }
    site.status = "active";
    site.approvedBy = approvedBy;
    site.approvedAt = new Date();
    await this.siteRepo.getEntityManager().flush();
  }

  async suspend(site: CrawlSite): Promise<void> {
    if (site.status !== "active") {
      throw stateError("Only active sites can be suspended.");
    }
    site.status = "suspended";
    await this.siteRepo.getEntityManager().flush();
  }

  private parseHttpsUrl(value: string, plugin: { validateEntryUrl(url: URL, config: unknown): string | null }, config: unknown): URL {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw validationError("URL is invalid.");
    }
    const issue = plugin.validateEntryUrl(url, config);
    if (issue !== null) {
      throw validationError(issue);
    }
    return url;
  }
}
