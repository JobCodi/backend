import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { Inject } from "@nestjs/common";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { SearchCriteriaVersion } from "../criteria/entities/search-criteria-version.entity";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { IngestionService } from "./ingestion.service";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Cache refresh helper for operations. ProfileRefreshSchedulerService owns the
 * only automatic 06:00 KST schedule because it rebuilds user-visible feeds too.
 */
@Injectable()
export class IngestionSchedulerService {
  private readonly logger = new Logger(IngestionSchedulerService.name);

  constructor(
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    @InjectRepository(SearchCriteriaVersion) private readonly criteriaRepo: EntityRepository<SearchCriteriaVersion>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    private readonly ingestionService: IngestionService,
  ) {}

  async refreshResidentCache(): Promise<void> {
    const since = new Date(Date.now() - SEVEN_DAYS_MS);
    const sessions = await this.sessionRepo.find({ status: "ready", updatedAt: { $gte: since } });
    this.logger.log(`Daily refresh: ${sessions.length} active session(s) in the last 7 days.`);

    for (const session of sessions) {
      const latest = await this.criteriaRepo.findOne(
        { session: session.id, confirmedAt: { $ne: null } },
        { orderBy: { version: "desc" } },
      );
      if (latest === null) {
        continue;
      }
      const criteria = this.contracts.searchCriteriaSchema.safeParse(latest.payload);
      if (!criteria.success) {
        continue;
      }
      await this.ingestionService.collectFor(this.contracts.queryFromCriteria(criteria.data), "scheduled");
    }
  }
}
