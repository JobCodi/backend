import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { User } from "../user-auth/entities/user.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobProfile } from "./entities/job-profile.entity";
import { DailyFeedSummary } from "../feed/entities/daily-feed-summary.entity";

export interface ActiveProfileDto {
  readonly sessionId: string;
  readonly status: string;
}

@Injectable()
export class ProfileService {
  constructor(
    @InjectRepository(JobProfile) private readonly profiles: EntityRepository<JobProfile>,
    @InjectRepository(DailyFeedSummary) private readonly summaries: EntityRepository<DailyFeedSummary>,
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

  async getDailySummary(userId: string): Promise<DailyFeedSummary | null> {
    const profile = await this.profiles.findOne({ user: userId }, { populate: ["session"] });
    if (profile === null) return null;
    return this.summaries.findOne(
      { userId, sessionId: profile.session.id },
      { orderBy: { generatedAt: "desc" } },
    );
  }
}
