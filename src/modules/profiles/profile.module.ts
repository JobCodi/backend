import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { FeedModule } from "../feed/feed.module";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { User } from "../user-auth/entities/user.entity";
import { JobProfile } from "./entities/job-profile.entity";
import { DailyFeedSummary } from "../feed/entities/daily-feed-summary.entity";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { JobsModule } from "../jobs/jobs.module";
import { ProfileController } from "./profile.controller";
import { ProfileRefreshSchedulerService } from "./profile-refresh-scheduler.service";
import { ProfileService } from "./profile.service";

@Module({
  imports: [MikroOrmModule.forFeature([JobProfile, User, DiscoverySession, DailyFeedSummary, SearchCriteriaVersion]), UserAuthModule, FeedModule, JobsModule],
  controllers: [ProfileController],
  providers: [ProfileService, ProfileRefreshSchedulerService],
  exports: [ProfileService],
})
export class ProfileModule {}
