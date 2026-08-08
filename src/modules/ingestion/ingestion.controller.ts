import { BadRequestException, Body, ConflictException, Controller, Get, Headers, HttpCode, HttpStatus, Inject, NotFoundException, Param, Patch, Post } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../config/env.schema";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { parseOrThrow } from "../../common/utils/validate.util";
import { CrawlSiteService, type CreateCrawlSiteInput } from "./crawl-site.service";
import type { CrawlSite, CrawlSiteStatus } from "./entities/crawl-site.entity";
import { BuiltinCrawlPluginRegistry } from "./plugins/builtin-crawl-plugin.registry";
import { IngestionService } from "./ingestion.service";
import { AdminAuthService } from "../admin-auth/admin-auth.service";

interface ManualRunRequest {
  readonly sourceId?: string;
  readonly query?: unknown;
}

interface CrawlSiteTransitionRequest {
  readonly status?: CrawlSiteStatus;
}

function toCrawlSiteResponse(site: CrawlSite): Record<string, unknown> {
  return {
    id: site.id,
    sourceId: site.sourceId,
    displayName: site.displayName,
    pluginId: site.pluginId,
    pluginConfig: site.pluginConfig,
    entryUrls: site.entryUrls.getItems().map((entryUrl) => entryUrl.url),
    termsUrl: site.termsUrl,
    status: site.status,
    minIntervalMs: site.minIntervalMs,
    approvedAt: site.approvedAt,
    approvedBy: site.approvedBy,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  };
}

/** rest-api.md §8 — `GET /ingestion/sources` is public-safe; administrator mutations require `X-Admin-Token`. */
@Controller("ingestion")
export class IngestionController {
  constructor(
    private readonly ingestionService: IngestionService,
    private readonly configService: ConfigService<EnvConfig, true>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    private readonly crawlSiteService: CrawlSiteService,
    private readonly pluginRegistry: BuiltinCrawlPluginRegistry,
    private readonly adminAuthService: AdminAuthService,
  ) {}

  private async requireAdmin(token: string | undefined, authorization?: string): Promise<void> {
    const adminToken = this.configService.get("ADMIN_TOKEN", { infer: true });
    if (adminToken.length > 0 && token === adminToken) return;
    await this.adminAuthService.authenticate(authorization);
  }

  private async requireSite(id: string): Promise<CrawlSite> {
    const site = await this.crawlSiteService.findById(id);
    if (site === null) {
      throw new NotFoundException("Crawl site was not found.");
    }
    return site;
  }

  private rethrowCrawlSiteError(error: unknown): never {
    if (error instanceof Error && error.message.startsWith("validation:")) {
      throw new BadRequestException(error.message.slice("validation:".length).trim());
    }
    if (error instanceof Error && error.message.startsWith("state:")) {
      throw new ConflictException(error.message.slice("state:".length).trim());
    }
    throw error;
  }

  @Get("sources")
  async getSources(): Promise<{ readonly sources: unknown }> {
    return { sources: await this.ingestionService.listSources() };
  }

  @Get("plugins")
  async getPlugins(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<{ readonly plugins: unknown }> {
    await this.requireAdmin(token, authorization);
    return { plugins: this.pluginRegistry.list() };
  }

  @Get("crawl-sites")
  async getCrawlSites(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<{ readonly crawlSites: readonly Record<string, unknown>[] }> {
    await this.requireAdmin(token, authorization);
    const sites = await this.crawlSiteService.list();
    return { crawlSites: sites.map(toCrawlSiteResponse) };
  }

  @Post("crawl-sites")
  async createCrawlSite(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
    @Body() body: CreateCrawlSiteInput,
  ): Promise<Record<string, unknown>> {
    await this.requireAdmin(token, authorization);
    try {
      return toCrawlSiteResponse(await this.crawlSiteService.create(body));
    } catch (error) {
      return this.rethrowCrawlSiteError(error);
    }
  }

  @Patch("crawl-sites/:id/status")
  async transitionCrawlSite(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: CrawlSiteTransitionRequest,
  ): Promise<Record<string, unknown>> {
    await this.requireAdmin(token, authorization);
    const site = await this.requireSite(id);
    try {
      switch (body.status) {
        case "pending_review":
          await this.crawlSiteService.submitForReview(site);
          break;
        case "active":
          await this.crawlSiteService.approve(site, "admin");
          break;
        case "suspended":
          await this.crawlSiteService.suspend(site);
          break;
        default:
          throw new BadRequestException("Unsupported crawl-site status transition.");
      }
      return toCrawlSiteResponse(site);
    } catch (error) {
      return this.rethrowCrawlSiteError(error);
    }
  }

  @Post("crawl-sites/:id/runs")
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerCrawlSiteRun(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
    @Param("id") id: string,
    @Body() body: ManualRunRequest,
  ): Promise<{ readonly status: string }> {
    await this.requireAdmin(token, authorization);
    const site = await this.requireSite(id);
    if (site.status !== "active") {
      throw new ConflictException("Only active crawl sites can be executed.");
    }
    const query = parseOrThrow(this.contracts.criteriaQuerySchema, body.query ?? {});
    await this.ingestionService.collectFor(query, "manual", [site.sourceId]);
    return { status: "accepted" };
  }

  @Post("runs")
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerRun(
    @Headers("x-admin-token") token: string | undefined,
    @Headers("authorization") authorization: string | undefined,
    @Body() body: ManualRunRequest,
  ): Promise<{ readonly status: string }> {
    await this.requireAdmin(token, authorization);
    const query = parseOrThrow(this.contracts.criteriaQuerySchema, body.query ?? {});
    await this.ingestionService.collectFor(query, "manual");
    return { status: "accepted" };
  }
}
