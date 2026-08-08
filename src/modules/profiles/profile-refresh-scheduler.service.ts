import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { FeedService } from "../feed/feed.service";
import { JobProfile } from "./entities/job-profile.entity";

@Injectable()
export class ProfileRefreshSchedulerService {
  private readonly logger = new Logger(ProfileRefreshSchedulerService.name);

  constructor(
    @InjectRepository(JobProfile) private readonly profiles: EntityRepository<JobProfile>,
    private readonly feedService: FeedService,
  ) {}

  @Cron("0 6 * * *", { timeZone: "Asia/Seoul" })
  async runDailyRefresh(): Promise<void> {
    const profiles = await this.profiles.find({}, { populate: ["session"] });
    this.logger.log(`Daily profile refresh: ${profiles.length} active profile(s).`);
    for (const profile of profiles) {
      await this.feedService.refreshForSchedule(profile.session);
    }
  }
}
