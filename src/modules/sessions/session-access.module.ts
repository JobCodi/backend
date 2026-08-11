import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { DiscoverySession } from "./entities/discovery-session.entity";
import { SessionAccessService } from "./session-access.service";

@Module({
  imports: [MikroOrmModule.forFeature([DiscoverySession]), UserAuthModule],
  providers: [SessionAccessService],
  exports: [SessionAccessService],
})
export class SessionAccessModule {}
