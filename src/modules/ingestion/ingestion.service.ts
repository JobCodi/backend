import { Inject, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { ConfigService } from "@nestjs/config";
import type { CriteriaQuery, NormalizedPosting, RetrievalProjection, SourceSummaryEntry } from "@jobcodi/contracts";
import type { SourceAdapter, SourceStatus } from "@jobcodi/job-mcp";
import { JOB_MCP } from "../../shared/application-modules.tokens";
import type { JobMcpModule } from "../../shared/application-modules.types";
import type { EnvConfig } from "../../config/env.schema";
import { IngestionRun } from "./entities/ingestion-run.entity";
import { CrawlSite } from "./entities/crawl-site.entity";
import { loadAtsBoardsConfig } from "./ats-boards.util";
import { CONFIGURED_SITE_ADAPTER_FACTORY } from "./configured-site-adapter.token";
import type { ConfiguredSiteAdapterFactory } from "./configured-site-adapter.factory";

const SOURCE_TIMEOUT_MS = 15_000;
const MAX_RESULTS_PER_SOURCE = 100;
/** Below this many DB-resident postings, a session-confirm trigger also calls out to adapters (ingestion.md §9). */
export const MIN_RESIDENT_POSTINGS_BEFORE_FETCH = 20;

export interface CollectionOutcome {
  readonly normalizedBySource: ReadonlyMap<string, readonly NormalizedPosting[]>;
  readonly sourceSummary: readonly SourceSummaryEntry[];
}

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    @Inject(JOB_MCP) private readonly jobMcp: JobMcpModule,
    private readonly configService: ConfigService<EnvConfig, true>,
    @InjectRepository(IngestionRun) private readonly runRepo: EntityRepository<IngestionRun>,
    @InjectRepository(CrawlSite) private readonly crawlSiteRepo: EntityRepository<CrawlSite>,
    @Inject(CONFIGURED_SITE_ADAPTER_FACTORY) private readonly configuredSiteAdapterFactory: ConfiguredSiteAdapterFactory,
  ) {}

  private async buildAdapters(): Promise<readonly SourceAdapter[]> {
    const boards = loadAtsBoardsConfig();
    const sites = await this.crawlSiteRepo.find({ status: "active" }, { populate: ["entryUrls"] });
    return [
      this.jobMcp.createWork24Adapter(),
      this.jobMcp.createSaraminAdapter(),
      this.jobMcp.createJobKoreaAdapter(),
      this.jobMcp.createJasoseolAdapter(),
      this.jobMcp.createGreenhouseAdapter({ boards: boards.greenhouse }),
      this.jobMcp.createLeverAdapter({ companies: boards.lever }),
      this.jobMcp.createMockSeedAdapter(),
      ...this.configuredSiteAdapterFactory.createFor(sites),
    ];
  }

  /** `GET /ingestion/sources` — public-safe status only, no secrets. */
  async listSources(): Promise<readonly SourceStatus[]> {
    const adapters = await this.buildAdapters();
    return adapters.map((adapter) => this.jobMcp.describeSource(adapter));
  }

  private userAgent(): string {
    return this.configService.get("INGEST_USER_AGENT", { infer: true });
  }

  /**
   * Runs every enabled adapter for `query`, normalizes + dedupe-keys the
   * results, and records one `ingestion_run` row per source
   * (data-model.md). Adapter failures never abort the whole run
   * (ingestion.md §10) — they're reflected in `sourceSummary`.
   */
  async collectFor(
    query: CriteriaQuery,
    trigger: "session" | "scheduled" | "manual" = "session",
    sourceIds?: readonly string[],
  ): Promise<CollectionOutcome> {
    const attemptedAt = new Date().toISOString();
    const allAdapters = await this.buildAdapters();
    const adapters = sourceIds === undefined || sourceIds.length === 0
      ? allAdapters
      : allAdapters.filter((adapter) => sourceIds.includes(adapter.id));
    const normalizedBySource = new Map<string, readonly NormalizedPosting[]>();
    const summary: SourceSummaryEntry[] = [];

    await Promise.all(
      adapters.map(async (adapter) => {
        if (!adapter.isEnabled()) {
          summary.push({
            sourceId: adapter.id,
            kind: adapter.kind,
            displayName: adapter.displayName,
            status: "skipped",
            fetched: 0,
            skipReason: adapter.disabledReason(),
            attemptedAt,
          });
          return;
        }

        const run = new IngestionRun();
        run.trigger = trigger;
        run.sourceId = adapter.id;
        run.query = query;
        this.runRepo.getEntityManager().persist(run);

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
        let retrievalProjection: RetrievalProjection | undefined;
        try {
          retrievalProjection = adapter.retrievalProjection?.(query);
          const result = await adapter.search(query, {
            signal: controller.signal,
            maxResults: MAX_RESULTS_PER_SOURCE,
            userAgent: this.userAgent(),
          });
          const errors = [...result.errors];
          const normalized: NormalizedPosting[] = [];
          for (const raw of result.postings) {
            const posting = this.jobMcp.normalizePosting(raw, adapter.id);
            if (posting === null) {
              errors.push({
                stage: "normalize",
                message: "Skipped a posting with an invalid outbound URL.",
              });
              continue;
            }
            normalized.push(this.jobMcp.withDedupeKey(posting));
          }
          normalizedBySource.set(adapter.id, normalized);

          run.status = errors.length === 0 ? "succeeded" : "partial";
          run.fetchedCount = normalized.length;
          run.errors = errors;
          run.finishedAt = new Date();

          summary.push({
            sourceId: adapter.id,
            kind: adapter.kind,
            displayName: adapter.displayName,
            status: errors.length === 0 ? "succeeded" : "partial",
            fetched: normalized.length,
            skipReason: null,
            attemptedAt,
            ...(retrievalProjection === undefined ? {} : { retrievalProjection }),
          });
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : "Unknown ingestion failure.";
          this.logger.warn(`Source "${adapter.id}" failed: ${message}`);
          run.status = "failed";
          run.errors = [{ stage: "search", message }];
          run.finishedAt = new Date();

          summary.push({
            sourceId: adapter.id,
            kind: adapter.kind,
            displayName: adapter.displayName,
            status: "failed",
            fetched: 0,
            skipReason: null,
            attemptedAt,
            ...(retrievalProjection === undefined ? {} : { retrievalProjection }),
          });
        } finally {
          clearTimeout(timeout);
        }
      }),
    );

    await this.runRepo.getEntityManager().flush();
    return { normalizedBySource, sourceSummary: summary };
  }
}
