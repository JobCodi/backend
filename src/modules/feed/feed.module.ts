import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobFeed } from "./entities/job-feed.entity";
import { JobFeedItem } from "./entities/job-feed-item.entity";
import { UserJobPreference } from "../job-preferences/entities/user-job-preference.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobsModule } from "../jobs/jobs.module";
import { IngestionModule } from "../ingestion/ingestion.module";
import { FeedService } from "./feed.service";
import { FeedController } from "./feed.controller";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { DailyFeedSummary } from "./entities/daily-feed-summary.entity";
import { DailyFeedSummaryService } from "./daily-feed-summary.service";
import { SessionAccessModule } from "../sessions/session-access.module";

@Module({
  imports: [MikroOrmModule.forFeature([JobFeed, JobFeedItem, DiscoverySession, UserJobPreference, DailyFeedSummary]), JobsModule, IngestionModule, UserAuthModule, SessionAccessModule],
  controllers: [FeedController],
  providers: [FeedService, DailyFeedSummaryService],
  exports: [FeedService, DailyFeedSummaryService],
})
export class FeedModule {}
