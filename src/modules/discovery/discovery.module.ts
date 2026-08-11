import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { DiscoveryTurn } from "./entities/discovery-turn.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { JobsModule } from "../jobs/jobs.module";
import { CriteriaModule } from "../criteria/criteria.module";
import { DiscoveryService } from "./discovery.service";
import { DiscoveryController } from "./discovery.controller";
import { SessionAccessModule } from "../sessions/session-access.module";

/**
 * `DiscoverySession` is registered here too (not just in `SessionsModule`)
 * because this module's controller receives `sessionId` directly on
 * `POST /sessions/:id/turns` and must load/update the session itself.
 * `SearchCriteriaVersion`/`JobFeed` do the same in their own modules — see
 * the final report for why this beats a circular `SessionsModule` import.
 */
@Module({
  imports: [MikroOrmModule.forFeature([DiscoveryTurn, DiscoverySession]), JobsModule, CriteriaModule, SessionAccessModule],
  controllers: [DiscoveryController],
  providers: [DiscoveryService],
  exports: [DiscoveryService],
})
export class DiscoveryModule {}
