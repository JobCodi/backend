import { Inject, Injectable } from "@nestjs/common";
import type { CriteriaQuery, JobPosting, PageRequest, TaxonomyEntry, TaxonomyKind } from "@jobcodi/contracts";
import type { JobQueryPort, JobSearchResult } from "@jobcodi/job-mcp";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { JobsService } from "./jobs.service";

/**
 * Implements `@jobcodi/job-mcp`'s `JobQueryPort` over MikroORM/Postgres.
 * This is the dependency-inversion seam overview.md §3.2 describes: job-mcp
 * defines the port, root `src` supplies the implementation and injects it
 * into `JobMcpServer` through a TypeMCP `InstanceResolver`.
 */
@Injectable()
export class JobQueryAdapter implements JobQueryPort {
  constructor(
    private readonly jobsService: JobsService,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
  ) {}

  async count(query: CriteriaQuery): Promise<number> {
    return this.jobsService.count(query);
  }

  async search(query: CriteriaQuery, page: PageRequest): Promise<JobSearchResult> {
    return this.jobsService.search(query, page);
  }

  async get(id: string): Promise<JobPosting | null> {
    return this.jobsService.get(id);
  }

  async taxonomy(kind: TaxonomyKind): Promise<readonly TaxonomyEntry[]> {
    return this.contracts.taxonomyEntries(kind);
  }
}
