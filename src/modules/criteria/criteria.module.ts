import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { SearchCriteriaVersion } from "./entities/search-criteria-version.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobsModule } from "../jobs/jobs.module";
import { FeedModule } from "../feed/feed.module";
import { ProfileModule } from "../profiles/profile.module";
import { CriteriaService } from "./criteria.service";
import { CriteriaController } from "./criteria.controller";
import { SessionAccessModule } from "../sessions/session-access.module";

@Module({
  imports: [MikroOrmModule.forFeature([SearchCriteriaVersion, DiscoverySession]), JobsModule, FeedModule, ProfileModule, SessionAccessModule],
  controllers: [CriteriaController],
  providers: [CriteriaService],
  exports: [CriteriaService],
})
export class CriteriaModule {}
