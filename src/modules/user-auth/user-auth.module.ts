import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { UserAuthController } from "./user-auth.controller";
import { UserAuthGuard } from "./user-auth.guard";
import { UserAuthService } from "./user-auth.service";
import { User } from "./entities/user.entity";
import { UserRefreshToken } from "./entities/user-refresh-token.entity";

@Module({
  imports: [MikroOrmModule.forFeature([User, UserRefreshToken])],
  controllers: [UserAuthController],
  providers: [UserAuthService, UserAuthGuard],
  exports: [UserAuthService, UserAuthGuard],
})
export class UserAuthModule {}
