import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { JobsModule } from "../jobs/jobs.module";
import { JobPreferencesModule } from "../job-preferences/job-preferences.module";
import { UserAuthModule } from "../user-auth/user-auth.module";
import { UserJobApplicationController } from "./user-job-application.controller";
import { UserJobApplication } from "./entities/user-job-application.entity";
import { UserJobApplicationService } from "./user-job-application.service";

@Module({
  imports: [MikroOrmModule.forFeature([UserJobApplication]), JobsModule, JobPreferencesModule, UserAuthModule],
  controllers: [UserJobApplicationController],
  providers: [UserJobApplicationService],
  exports: [UserJobApplicationService],
})
export class JobApplicationsModule {}
