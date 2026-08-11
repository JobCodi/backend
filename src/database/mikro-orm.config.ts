import { defineConfig } from "@mikro-orm/postgresql";
import { Migrator } from "@mikro-orm/migrations";
import { DiscoverySession } from "../modules/sessions/entities/discovery-session.entity";
import { DiscoveryTurn } from "../modules/discovery/entities/discovery-turn.entity";
import { SearchCriteriaVersion } from "../modules/criteria/entities/search-criteria-version.entity";
import { JobPosting } from "../modules/jobs/entities/job-posting.entity";
import { JobFeed } from "../modules/feed/entities/job-feed.entity";
import { JobFeedItem } from "../modules/feed/entities/job-feed-item.entity";
import { IngestionRun } from "../modules/ingestion/entities/ingestion-run.entity";
import { CrawlSite } from "../modules/ingestion/entities/crawl-site.entity";
import { CrawlSiteEntryUrl } from "../modules/ingestion/entities/crawl-site-entry-url.entity";
import { AdminUser } from "../modules/admin-auth/entities/admin-user.entity";
import { JobProfile } from "../modules/profiles/entities/job-profile.entity";
import { User } from "../modules/user-auth/entities/user.entity";
import { UserRefreshToken } from "../modules/user-auth/entities/user-refresh-token.entity";
import { UserJobPreference } from "../modules/job-preferences/entities/user-job-preference.entity";
import { UserJobApplication } from "../modules/job-applications/entities/user-job-application.entity";
import { DailyFeedSummary } from "../modules/feed/entities/daily-feed-summary.entity";

/**
 * Entities are listed explicitly rather than glob-discovered — the list is
 * short, and it sidesteps ts-node/dist glob discrepancies between the source
 * development server (runs from `src`) and the built app (runs from `dist`).
 */
export const ENTITIES = [
  DiscoverySession,
  DiscoveryTurn,
  SearchCriteriaVersion,
  JobPosting,
  JobFeed,
  JobFeedItem,
  IngestionRun,
  CrawlSite,
  CrawlSiteEntryUrl,
  AdminUser,
  User,
  UserRefreshToken,
  JobProfile,
  UserJobPreference,
  UserJobApplication,
  DailyFeedSummary,
];

export default defineConfig({
  clientUrl: process.env["DATABASE_URL"] ?? "postgresql://jobcodi:jobcodi@localhost:5432/jobcodi",
  entities: ENTITIES,
  extensions: [Migrator],
  migrations: {
    path: "dist/database/migrations",
    pathTs: "src/database/migrations",
    tableName: "mikro_orm_migrations",
    transactional: true,
  },
  debug: process.env["MIKRO_ORM_DEBUG"] === "true",
});
