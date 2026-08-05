import { Module } from "@nestjs/common";
import { MikroOrmModule } from "@mikro-orm/nestjs";
import { IngestionRun } from "./entities/ingestion-run.entity";
import { CrawlSite } from "./entities/crawl-site.entity";
import { CrawlSiteEntryUrl } from "./entities/crawl-site-entry-url.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { IngestionService } from "./ingestion.service";
import { IngestionController } from "./ingestion.controller";
import { IngestionSchedulerService } from "./ingestion-scheduler.service";
import { AdminAuthModule } from "../admin-auth/admin-auth.module";
import { CrawlSiteService } from "./crawl-site.service";
import { BuiltinCrawlPluginRegistry } from "./plugins/builtin-crawl-plugin.registry";
import { ConfiguredSiteAdapterFactory } from "./configured-site-adapter.factory";
import { CONFIGURED_SITE_ADAPTER_FACTORY } from "./configured-site-adapter.token";

@Module({
  imports: [AdminAuthModule, MikroOrmModule.forFeature([IngestionRun, CrawlSite, CrawlSiteEntryUrl, DiscoverySession, SearchCriteriaVersion])],
  controllers: [IngestionController],
  providers: [
    IngestionService,
    IngestionSchedulerService,
    CrawlSiteService,
    BuiltinCrawlPluginRegistry,
    ConfiguredSiteAdapterFactory,
    { provide: CONFIGURED_SITE_ADAPTER_FACTORY, useExisting: ConfiguredSiteAdapterFactory },
  ],
  exports: [IngestionService],
})
export class IngestionModule {}
