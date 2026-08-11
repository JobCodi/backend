import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { DiscoverySession } from "./entities/discovery-session.entity";
import { DiscoveryTurn } from "../discovery/entities/discovery-turn.entity";
import { DiscoveryModule } from "../discovery/discovery.module";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { SessionsService } from "./sessions.service";
import { SessionsController } from "./sessions.controller";
import { SessionAccessModule } from "./session-access.module";

@Module({
  imports: [MikroOrmModule.forFeature([DiscoverySession, DiscoveryTurn]), DiscoveryModule, UserAuthModule, SessionAccessModule],
  controllers: [SessionsController],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
