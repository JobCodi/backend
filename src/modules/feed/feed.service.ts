import { Inject, Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import type { FeedSort, JobFeedItem as JobFeedItemDto, MatchReason, ScoreBreakdown, SourceSummaryEntry } from "@jobcodi/contracts";
import { CONTRACTS, JOB_MCP } from "../../shared/application-modules.tokens";
import type { ContractsModule, JobMcpModule } from "../../shared/application-modules.types";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { JobsService } from "../jobs/jobs.service";
import { IngestionService, MIN_RESIDENT_POSTINGS_BEFORE_FETCH } from "../ingestion/ingestion.service";
import { JobFeed } from "./entities/job-feed.entity";
import { JobFeedItem } from "./entities/job-feed-item.entity";
import { UserJobPreference } from "../job-preferences/entities/user-job-preference.entity";
import { decodeRankCursor, encodeRankCursor } from "../../common/utils/cursor.util";
import { calculateDailyFeedChange } from "./daily-feed-change.util";
import { DailyFeedSummaryService } from "./daily-feed-summary.service";

export interface GetFeedPage {
  readonly cursor?: string | null;
  readonly limit: number;
  readonly sort: FeedSort;
  readonly minScore: number;
  readonly preference: "all" | "saved";
}

export type FeedResponse =
  | { readonly status: "collecting"; readonly progress: { readonly completedSources: number; readonly totalSources: number } }
  | {
      readonly status: "ready";
      readonly feedId: string;
      readonly criteriaVersion: number;
      readonly generatedAt: string;
      readonly totalCount: number;
      readonly sourceSummary: readonly SourceSummaryEntry[];
      readonly items: readonly JobFeedItemDto[];
      readonly nextCursor: string | null;
      readonly hasMore: boolean;
    }
  | {
      readonly status: "failed";
      readonly generatedAt: string;
      readonly error: { readonly code: "COLLECTION_FAILED"; readonly message: string };
      readonly sourceSummary: readonly SourceSummaryEntry[];
      readonly retryable: boolean;
    };

const REFRESH_MIN_INTERVAL_MS = 5 * 60 * 1000;

@Injectable()
export class FeedService {
  private readonly logger = new Logger(FeedService.name);
  private readonly scheduledFeedIds = new Set<string>();

  constructor(
    @InjectRepository(JobFeed) private readonly feedRepo: EntityRepository<JobFeed>,
    @InjectRepository(JobFeedItem) private readonly itemRepo: EntityRepository<JobFeedItem>,
    @InjectRepository(UserJobPreference) private readonly preferenceRepo: EntityRepository<UserJobPreference>,
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    private readonly jobsService: JobsService,
    private readonly ingestionService: IngestionService,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    @Inject(JOB_MCP) private readonly jobMcp: JobMcpModule,
    private readonly dailySummaries: DailyFeedSummaryService,
  ) {}

  async getLatestForSession(sessionId: string): Promise<JobFeed | null> {
    return this.feedRepo.findOne({ session: sessionId }, { orderBy: { createdAt: "desc" }, populate: ["criteria"] });
  }

  startCollection(feedId: string, recordDailySummary = false): void {
    if (this.scheduledFeedIds.has(feedId)) {
      return;
    }
    this.scheduledFeedIds.add(feedId);
    void this.runCollection(feedId, recordDailySummary)
      .catch((cause: unknown) => {
        this.logger.error(`Collection failed for feed ${feedId}: ${cause instanceof Error ? cause.message : "unknown error"}`);
      })
      .finally(() => {
        this.scheduledFeedIds.delete(feedId);
      });
  }

  /**
   * Creates the `job_feed` row synchronously (so the caller can respond
   * `202` with a `feedId` immediately) and kicks off the actual collection
   * in the background — collection must not block the HTTP response
   * (overview.md §4.3).
   */
  async beginCollection(session: DiscoverySession, criteriaVersion: SearchCriteriaVersion): Promise<JobFeed> {
    const feed = new JobFeed();
    feed.session = session;
    feed.criteria = criteriaVersion;
    feed.status = "collecting";
    this.feedRepo.getEntityManager().persist(feed);
    await this.feedRepo.getEntityManager().flush();

    this.startCollection(feed.id);

    return feed;
  }

  private async runCollection(feedId: string, recordDailySummary = false): Promise<void> {
    const feed = await this.feedRepo.findOne({ id: feedId }, { populate: ["session", "criteria"] });
    if (feed === null) {
      return;
    }

    try {
      const criteria = this.contracts.searchCriteriaSchema.parse(feed.criteria.payload);
      const query = this.contracts.queryFromCriteria(criteria);

      const residentCount = await this.jobsService.count(query);
      let sourceSummary: SourceSummaryEntry[] = [];
      if (residentCount < MIN_RESIDENT_POSTINGS_BEFORE_FETCH) {
        const collected = await this.ingestionService.collectFor(query, "session", criteria.selectedCrawlSites ?? []);
        sourceSummary = [...collected.sourceSummary];
        for (const [sourceId, postings] of collected.normalizedBySource) {
          await this.jobsService.upsertNormalized(sourceId, postings);
        }
      } else {
        sourceSummary = [
          {
            sourceId: "cache",
            kind: "official-api",
            displayName: "이미 수집된 공고",
            status: "succeeded",
            fetched: residentCount,
            skipReason: null,
            attemptedAt: new Date().toISOString(),
          },
        ];
      }

      const attemptedSources = sourceSummary.filter((entry) => entry.status !== "skipped");
      const allFailed = attemptedSources.length > 0 && attemptedSources.every((entry) => entry.status === "failed");

      const postings = await this.jobsService.findAllMatching(query);
      const sourceKindById = new Map((await this.ingestionService.listSources()).map((s) => [s.id, s.kind] as const));

      const groups = this.jobMcp.groupByDedupeKey(
        postings.map((posting) => ({
          posting: {
            sourceId: posting.sourceId,
            sourceKey: posting.sourceKey,
            dedupeKey: posting.dedupeKey,
            title: posting.title,
            companyName: posting.companyName,
            companyNameRaw: posting.companyNameRaw,
            companySize: posting.companySize as never,
            companySizeInferred: posting.companySizeInferred,
            jobFamily: posting.jobFamily as never,
            roles: posting.roles as never,
            regionCode: posting.regionCode as never,
            regionDetail: posting.regionDetail,
            employmentType: posting.employmentType as never,
            experienceLevels: posting.experienceLevels as never,
            experienceRequirementKind: posting.experienceRequirementKind as never,
            minExperienceYears: posting.minExperienceYears,
            maxExperienceYears: posting.maxExperienceYears,
            workModes: posting.workModes as never,
            workScheduleFlags: posting.workScheduleFlags as never,
            exclusionFlags: posting.exclusionFlags as never,
            salaryMin: posting.salaryMin,
            salaryMax: posting.salaryMax,
            salaryText: posting.salaryText,
            techStack: posting.techStack,
            keywords: posting.keywords,
            url: posting.url,
            postedAt: posting.postedAt,
            closesAt: posting.closesAt,
            isRolling: posting.isRolling,
            contentHash: posting.contentHash,
          },
          sourceKind: sourceKindById.get(posting.sourceId) ?? "official-api",
        })),
      );

      const byId = new Map<string, (typeof postings)[number]>(
        postings.map((p) => [`${p.sourceId}:${p.sourceKey}`, p]),
      );

      const scored: { readonly entity: (typeof postings)[number]; readonly score: number; readonly breakdown: ScoreBreakdown; readonly reasons: readonly MatchReason[]; readonly duplicateSourceIds: readonly string[] }[] = [];
      for (const group of groups) {
        const key = `${group.representative.sourceId}:${group.representative.sourceKey}`;
        const entity = byId.get(key);
        if (entity === undefined) {
          continue;
        }
        const dto = this.jobsService.toDto(entity);
        const result = this.jobMcp.scorePosting(criteria, dto);
        if (result === null) {
          continue;
        }
        scored.push({ entity, score: result.score, breakdown: result.breakdown, reasons: result.reasons, duplicateSourceIds: group.duplicateSourceIds });
      }

      scored.sort((a, b) => b.score - a.score);

      const em = this.itemRepo.getEntityManager();
      const existing = await this.itemRepo.find({ feed: feed.id }, { populate: ["posting"] });
      const previousPostingIds = existing.map((item) => item.posting.id);
      for (const item of existing) {
        em.remove(item);
      }

      scored.forEach((entry, index) => {
        const item = new JobFeedItem();
        item.feed = feed;
        item.posting = entry.entity;
        item.rank = index + 1;
        item.score = entry.score;
        item.scoreBreakdown = entry.breakdown;
        item.reasons = entry.reasons;
        item.duplicateSourceIds = [...entry.duplicateSourceIds];
        em.persist(item);
      });

      if (allFailed) {
        feed.status = "failed";
      } else {
        feed.status = "ready";
        feed.totalCount = scored.length;
      }
      feed.sourceSummary = sourceSummary;
      feed.generatedAt = new Date();
      feed.session.status = allFailed ? "collection_failed" : "ready";
      em.persist(feed.session);
      await em.flush();

      if (recordDailySummary && feed.status === "ready" && feed.session.ownerUserId !== null) {
        const change = calculateDailyFeedChange({
          previousPostingIds,
          currentPostings: scored.map(({ entity }) => ({ id: entity.id, closesAt: entity.closesAt, isRolling: entity.isRolling })),
          now: feed.generatedAt,
        });
        await this.dailySummaries.upsert({
          userId: feed.session.ownerUserId,
          sessionId: feed.session.id,
          refreshDate: formatKstDate(feed.generatedAt),
          ...change,
          generatedAt: feed.generatedAt,
        });
      }
    } catch (cause) {
      this.logger.error(`Collection error for feed ${feed.id}: ${cause instanceof Error ? cause.message : "unknown"}`);
      feed.status = "failed";
      feed.generatedAt = new Date();
      feed.session.status = "collection_failed";
      const em = this.feedRepo.getEntityManager();
      em.persist(feed.session);
      await em.flush();
    }
  }

  async getFeed(sessionId: string, page: GetFeedPage, userId: string | null = null): Promise<FeedResponse | null> {
    const feed = await this.feedRepo.findOne({ session: sessionId }, { orderBy: { createdAt: "desc" }, populate: ["criteria"] });
    if (feed === null) {
      return null;
    }

    if (feed.status === "collecting") {
      const sources = (await this.ingestionService.listSources()).filter((s) => s.enabled);
      return { status: "collecting", progress: { completedSources: 0, totalSources: sources.length } };
    }

    if (feed.status === "failed") {
      return {
        status: "failed",
        generatedAt: (feed.generatedAt ?? feed.createdAt).toISOString(),
        error: { code: "COLLECTION_FAILED", message: "채용 공고를 가져오지 못했습니다." },
        sourceSummary: (feed.sourceSummary as SourceSummaryEntry[]) ?? [],
        retryable: true,
      };
    }

    const offset = decodeRankCursor(page.cursor);
    const orderBy = orderByForSort(page.sort);
    const allItems = await this.itemRepo.find(
      { feed: feed.id, score: { $gte: page.minScore } },
      { orderBy, populate: ["posting"] },
    );
    const preferenceByJobId = new Map<string, "saved" | "excluded">();
    if (userId !== null && allItems.length > 0) {
      const preferences = await this.preferenceRepo.find(
        { userId, job: { $in: allItems.map((item) => item.posting.id) } },
        { populate: ["job"] },
      );
      for (const preference of preferences) {
        if (preference.job !== null) {
          preferenceByJobId.set(preference.job.id, preference.preference);
        }
      }
    }

    const matchingItems = allItems.filter((item) => {
      const preference = preferenceByJobId.get(item.posting.id) ?? "none";
      return page.preference === "saved" ? preference === "saved" : preference !== "excluded";
    });
    const total = matchingItems.length;
    const items = matchingItems.slice(offset, offset + page.limit);

    const dedupeKeys = items.map((item) => item.posting.dedupeKey);
    const relatedPostings = await this.jobsService.findByDedupeKeys(dedupeKeys);
    const alsoFoundOnByDedupeKey = new Map<string, string[]>();
    for (const posting of relatedPostings) {
      const list = alsoFoundOnByDedupeKey.get(posting.dedupeKey) ?? [];
      list.push(posting.sourceId);
      alsoFoundOnByDedupeKey.set(posting.dedupeKey, list);
    }

    const dtoItems: JobFeedItemDto[] = items.map((item) => {
      const alsoFoundOn = (alsoFoundOnByDedupeKey.get(item.posting.dedupeKey) ?? []).filter(
        (sourceId) => sourceId !== item.posting.sourceId,
      );
      return {
        id: item.id,
        rank: item.rank,
        score: item.score,
        scoreBreakdown: item.scoreBreakdown as ScoreBreakdown,
        reasons: item.reasons as MatchReason[],
        preference: preferenceByJobId.get(item.posting.id) ?? "none",
        posting: this.jobsService.toDto(item.posting, alsoFoundOn),
      };
    });

    const hasMore = offset + items.length < total;
    return {
      status: "ready",
      feedId: feed.id,
      criteriaVersion: feed.criteria.version,
      generatedAt: feed.generatedAt !== null ? feed.generatedAt.toISOString() : new Date().toISOString(),
      totalCount: total,
      sourceSummary: (feed.sourceSummary as SourceSummaryEntry[]) ?? [],
      items: dtoItems,
      nextCursor: hasMore ? encodeRankCursor(offset + items.length) : null,
      hasMore,
    };
  }

  /**
   * `GET /sessions/:id/feed/:itemId` — a single scored feed item.
   * Distinct from `GET /jobs/:id`, which returns posting metadata with no
   * score or reasons; the detail screen needs the match reasons, so it must
   * read the session-scoped feed item rather than the bare posting.
   */
  async getFeedItem(sessionId: string, itemId: string, userId: string | null = null): Promise<JobFeedItemDto | null> {
    const feed = await this.feedRepo.findOne({ session: sessionId }, { orderBy: { createdAt: "desc" } });
    if (feed === null) {
      return null;
    }

    const item = await this.itemRepo.findOne({ id: itemId, feed: feed.id }, { populate: ["posting"] });
    if (item === null) {
      return null;
    }

    const relatedPostings = await this.jobsService.findByDedupeKeys([item.posting.dedupeKey]);
    const alsoFoundOn = relatedPostings
      .filter((posting) => posting.sourceId !== item.posting.sourceId)
      .map((posting) => posting.sourceId);

    const preference = userId === null
      ? "none"
      : (await this.preferenceRepo.findOne({ userId, job: item.posting.id }))?.preference ?? "none";

    return {
      id: item.id,
      rank: item.rank,
      score: item.score,
      scoreBreakdown: item.scoreBreakdown as ScoreBreakdown,
      reasons: item.reasons as MatchReason[],
      preference,
      posting: this.jobsService.toDto(item.posting, alsoFoundOn),
    };
  }

  async refreshForSchedule(session: DiscoverySession): Promise<void> {
    const latestFeed = await this.feedRepo.findOne({ session: session.id }, { orderBy: { createdAt: "desc" } });
    if (latestFeed === null || latestFeed.status === "collecting") {
      return;
    }
    latestFeed.status = "collecting";
    latestFeed.lastRefreshedAt = new Date();
    session.status = "collecting";
    const em = this.feedRepo.getEntityManager();
    em.persist([latestFeed, session]);
    await em.flush();
    this.startCollection(latestFeed.id, true);
  }

  /** `POST /sessions/:id/feed/refresh` — rate-limited to once per 5 minutes per session. */
  async refresh(session: DiscoverySession): Promise<{ readonly ok: true } | { readonly ok: false; readonly retryAfterMs: number }> {
    const latestFeed = await this.feedRepo.findOne({ session: session.id }, { orderBy: { createdAt: "desc" }, populate: ["criteria"] });
    if (latestFeed === null) {
      return { ok: false, retryAfterMs: 0 };
    }
    const lastRun = latestFeed.lastRefreshedAt ?? latestFeed.generatedAt ?? latestFeed.createdAt;
    const elapsed = Date.now() - lastRun.getTime();
    if (elapsed < REFRESH_MIN_INTERVAL_MS) {
      return { ok: false, retryAfterMs: REFRESH_MIN_INTERVAL_MS - elapsed };
    }

    latestFeed.status = "collecting";
    latestFeed.lastRefreshedAt = new Date();
    this.feedRepo.getEntityManager().persist(latestFeed);
    await this.feedRepo.getEntityManager().flush();

    this.startCollection(latestFeed.id);

    return { ok: true };
  }
}

function formatKstDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function orderByForSort(sort: FeedSort): Record<string, unknown> {
  switch (sort) {
    case "score":
      return { score: "desc", rank: "asc" };
    case "recent":
      return { posting: { postedAt: "desc" } };
    case "deadline":
      return { posting: { closesAt: "asc" } };
  }
}
