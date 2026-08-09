import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { User } from "../user-auth/entities/user.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobProfile } from "./entities/job-profile.entity";
import { DailyFeedSummary } from "../feed/entities/daily-feed-summary.entity";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { JobsService } from "../jobs/jobs.service";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import type { SearchCriteria } from "@jobcodi/contracts";

export interface ActiveProfileDto {
  readonly sessionId: string;
  readonly status: string;
}

@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(JobProfile) private readonly profiles: EntityRepository<JobProfile>,
    @InjectRepository(DailyFeedSummary) private readonly summaries: EntityRepository<DailyFeedSummary>,
    @InjectRepository(SearchCriteriaVersion) private readonly criteriaVersions: EntityRepository<SearchCriteriaVersion>,
    private readonly jobs: JobsService,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
  ) {}

  async activateSession(session: DiscoverySession): Promise<void> {
    if (session.ownerUserId === null) {
      return;
    }

    const existing = await this.profiles.findOne({ user: session.ownerUserId });
    if (existing !== null) {
      existing.session = session;
      await this.profiles.getEntityManager().persistAndFlush(existing);
      return;
    }

    const profile = new JobProfile();
    profile.user = this.profiles.getEntityManager().getReference(User, session.ownerUserId);
    profile.session = session;
    await this.profiles.getEntityManager().persistAndFlush(profile);
  }

  async getActiveProfile(userId: string): Promise<ActiveProfileDto | null> {
    const profile = await this.profiles.findOne({ user: userId }, { populate: ["session"] });
    if (profile === null) return null;
    return { sessionId: profile.session.id, status: profile.session.status };
  }

  async getCriteriaComparison(userId: string): Promise<{
    readonly current: { readonly version: number; readonly estimatedCount: number; readonly payload: SearchCriteria };
    readonly previous: { readonly version: number; readonly estimatedCount: number; readonly payload: SearchCriteria } | null;
  } | null> {
    const profile = await this.profiles.findOne({ user: userId }, { populate: ["session"] });
    if (profile === null) return null;

    const versions = await this.criteriaVersions.find(
      { session: profile.session.id },
      { orderBy: { version: "desc" }, limit: 2 },
    );
    const mapped = await Promise.all(versions.map(async (version) => {
      const payload = this.contracts.searchCriteriaSchema.parse(version.payload);
      return {
        version: version.version,
        payload,
        estimatedCount: await this.jobs.count(this.contracts.queryFromCriteria(payload)),
      };
    }));
    const [current, previous] = mapped;
    if (current === undefined) return null;
    return { current, previous: previous ?? null };
  }

  async getDailySummary(userId: string): Promise<DailyFeedSummary | null> {
    const profile = await this.profiles.findOne({ user: userId }, { populate: ["session"] });
    if (profile === null) return null;
    return this.summaries.findOne(
      { userId, sessionId: profile.session.id },
      { orderBy: { generatedAt: "desc" } },
    );
  }
}
