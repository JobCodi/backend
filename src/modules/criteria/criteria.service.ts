import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { LockMode } from "@mikro-orm/core";
import type { CriteriaOrigin, SearchCriteria } from "@jobcodi/contracts";
import { CONTRACTS, JOB_MCP } from "../../shared/application-modules.tokens";
import type { ContractsModule, JobMcpModule } from "../../shared/application-modules.types";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobsService } from "../jobs/jobs.service";
import { JobFeed } from "../feed/entities/job-feed.entity";
import { FeedService } from "../feed/feed.service";
import { parseOrThrow } from "../../common/utils/validate.util";
import { SessionStateInvalidException } from "../../common/exceptions/domain.exception";
import { assertSessionStatus } from "../sessions/session-lifecycle.util";
import { ProfileService } from "../profiles/profile.service";
import { SearchCriteriaVersion } from "./entities/search-criteria-version.entity";

export interface CriteriaResponseDto {
  readonly version: number;
  readonly payload: SearchCriteria;
  readonly sources: Readonly<Record<string, CriteriaOrigin>>;
  readonly rationale: string | null;
  readonly unfilledSlots: readonly string[];
}

@Injectable()
export class CriteriaService {
  constructor(
    @InjectRepository(SearchCriteriaVersion) private readonly repo: EntityRepository<SearchCriteriaVersion>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    @Inject(JOB_MCP) private readonly jobMcp: JobMcpModule,
    private readonly jobsService: JobsService,
    private readonly feedService: FeedService,
    private readonly profiles: ProfileService,
  ) {}

  /** Called by `DiscoveryService` once the interview commits (turn 5, or an early `commit_criteria`). */
  async createInitialVersion(
    session: DiscoverySession,
    criteria: SearchCriteria,
    sources: Readonly<Record<string, CriteriaOrigin>>,
    rationale: string,
    unfilledSlots: readonly string[] = [],
  ): Promise<SearchCriteriaVersion> {
    const entity = new SearchCriteriaVersion();
    entity.session = session;
    entity.version = 1;
    entity.payload = criteria;
    entity.sources = sources;
    entity.rationale = rationale;
    entity.unfilledSlots = [...unfilledSlots];
    this.repo.getEntityManager().persist(entity);
    await this.repo.getEntityManager().flush();
    return entity;
  }

  async getLatestEntityOrThrow(sessionId: string): Promise<SearchCriteriaVersion> {
    const entity = await this.repo.findOne({ session: sessionId }, { orderBy: { version: "desc" } });
    if (entity === null) {
      throw new SessionStateInvalidException("아직 조건이 생성되지 않았습니다.");
    }
    return entity;
  }

  toDto(entity: SearchCriteriaVersion): CriteriaResponseDto {
    const payload = entity.payload as SearchCriteria;
    return {
      version: entity.version,
      payload,
      sources: (entity.sources as Record<string, CriteriaOrigin>) ?? {},
      rationale: entity.rationale,
      unfilledSlots: entity.unfilledSlots,
    };
  }

  async getLatest(sessionId: string): Promise<{ dto: CriteriaResponseDto; estimatedCount: number }> {
    const entity = await this.getLatestEntityOrThrow(sessionId);
    const criteria = this.contracts.searchCriteriaSchema.parse(entity.payload);
    const estimatedCount = await this.jobsService.count(this.contracts.queryFromCriteria(criteria));
    return { dto: this.toDto(entity), estimatedCount };
  }

  /** `PATCH /sessions/:id/criteria` — array fields are replaced, not merged (criteria.ts's `mergeCriteriaPatch`). */
  async patch(session: DiscoverySession, patchRaw: unknown): Promise<{ dto: CriteriaResponseDto; estimatedCount: number }> {
    assertSessionStatus(session, "criteria_ready", "수집이 시작된 뒤에는 조건을 수정할 수 없습니다.");
    const latest = await this.getLatestEntityOrThrow(session.id);
    const patch = parseOrThrow(this.contracts.criteriaPatchSchema, patchRaw);
    const base = this.contracts.searchCriteriaSchema.parse(latest.payload);
    const merged = this.contracts.mergeCriteriaPatch(base, patch);

    const nextVersion = new SearchCriteriaVersion();
    nextVersion.session = session;
    nextVersion.version = latest.version + 1;
    nextVersion.payload = merged;
    const sources = { ...(latest.sources as Record<string, CriteriaOrigin>) };
    for (const field of Object.keys(patch)) {
      sources[field] = { origin: "manual" };
    }
    nextVersion.sources = sources;
    nextVersion.rationale = latest.rationale;

    this.repo.getEntityManager().persist(nextVersion);
    await this.repo.getEntityManager().flush();

    const estimatedCount = await this.jobsService.count(this.contracts.queryFromCriteria(merged));
    return { dto: this.toDto(nextVersion), estimatedCount };
  }

  /** `POST /sessions/:id/criteria/confirm` — atomically locks the session, creates one feed, then schedules collection. */
  async confirm(session: DiscoverySession): Promise<{ readonly feedId: string; readonly criteriaVersion: number }> {
    const result = await this.repo.getEntityManager().transactional(async (em) => {
      const lockedSession = await em.findOne(DiscoverySession, { id: session.id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (lockedSession === null) {
        throw new SessionStateInvalidException("세션을 찾을 수 없습니다.");
      }

      const feedRepo = em.getRepository(JobFeed);
      if (lockedSession.status === "collecting") {
        const existingFeed = await feedRepo.findOne({ session: lockedSession.id }, { orderBy: { createdAt: "desc" }, populate: ["criteria"] });
        if (existingFeed !== null) {
          return { feed: existingFeed, shouldStart: true };
        }
      }

      assertSessionStatus(lockedSession, "criteria_ready", "조건이 확정 가능한 상태가 아닙니다.");
      const latest = await em.findOne(SearchCriteriaVersion, { session: lockedSession.id }, { orderBy: { version: "desc" } });
      if (latest === null) {
        throw new SessionStateInvalidException("아직 조건이 생성되지 않았습니다.");
      }

      latest.confirmedAt = new Date();
      lockedSession.status = "collecting";
      const feed = new JobFeed();
      feed.session = lockedSession;
      feed.criteria = latest;
      em.persist([latest, lockedSession, feed]);
      return { feed, shouldStart: true };
    });

    if (result.shouldStart) {
      await this.profiles.activateSession(result.feed.session);
      this.feedService.startCollection(result.feed.id);
    }
    return { feedId: result.feed.id, criteriaVersion: result.feed.criteria.version };
  }
}
