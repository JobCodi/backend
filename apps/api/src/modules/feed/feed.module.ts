import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobFeed } from "./entities/job-feed.entity";
import { JobFeedItem } from "./entities/job-feed-item.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobsModule } from "../jobs/jobs.module";
import { IngestionModule } from "../ingestion/ingestion.module";
import { FeedService } from "./feed.service";
import { FeedController } from "./feed.controller";

@Module({
  imports: [MikroOrmModule.forFeature([JobFeed, JobFeedItem, DiscoverySession]), JobsModule, IngestionModule],
  controllers: [FeedController],
  providers: [FeedService],
  exports: [FeedService],
})
export class FeedModule {}
