import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { IngestionRun } from "./entities/ingestion-run.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { IngestionService } from "./ingestion.service";
import { IngestionController } from "./ingestion.controller";
import { IngestionSchedulerService } from "./ingestion-scheduler.service";

@Module({
  imports: [MikroOrmModule.forFeature([IngestionRun, DiscoverySession, SearchCriteriaVersion])],
  controllers: [IngestionController],
  providers: [IngestionService, IngestionSchedulerService],
  exports: [IngestionService],
})
export class IngestionModule {}
