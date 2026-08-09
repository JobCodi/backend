import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { AppConfigModule } from "./config/configuration";
import { DatabaseModule } from "./database/database.module";
import { ApplicationModulesModule } from "./shared/application-modules.module";
import { SessionsModule } from "./modules/sessions/sessions.module";
import { DiscoveryModule } from "./modules/discovery/discovery.module";
import { CriteriaModule } from "./modules/criteria/criteria.module";
import { JobsModule } from "./modules/jobs/jobs.module";
import { FeedModule } from "./modules/feed/feed.module";
import { IngestionModule } from "./modules/ingestion/ingestion.module";
import { TaxonomyModule } from "./modules/taxonomy/taxonomy.module";
import { HealthModule } from "./modules/health/health.module";
import { AdminAuthModule } from "./modules/admin-auth/admin-auth.module";
import { ProfileModule } from "./modules/profiles/profile.module";
import { UserAuthModule } from "./modules/user-auth/user-auth.module";
import { JobPreferencesModule } from "./modules/job-preferences/job-preferences.module";
import { JobApplicationsModule } from "./modules/job-applications/job-applications.module";

@Module({
  imports: [
    AppConfigModule,
    ApplicationModulesModule,
    DatabaseModule,
    ScheduleModule.forRoot(),
    JobsModule,
    IngestionModule,
    FeedModule,
    CriteriaModule,
    DiscoveryModule,
    SessionsModule,
    TaxonomyModule,
    HealthModule,
    AdminAuthModule,
    UserAuthModule,
    JobPreferencesModule,
    JobApplicationsModule,
    ProfileModule,
  ],
})
export class AppModule {}
