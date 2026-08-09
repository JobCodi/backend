import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobsModule } from "../jobs/jobs.module";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { UserJobPreferenceController } from "./user-job-preference.controller";
import { UserJobPreference } from "./entities/user-job-preference.entity";
import { UserJobPreferenceService } from "./user-job-preference.service";

@Module({
  imports: [MikroOrmModule.forFeature([UserJobPreference]), JobsModule, UserAuthModule],
  controllers: [UserJobPreferenceController],
  providers: [UserJobPreferenceService],
  exports: [UserJobPreferenceService],
})
export class JobPreferencesModule {}
