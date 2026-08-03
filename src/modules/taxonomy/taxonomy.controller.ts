import { Controller, Get, Header, Inject } from "@nestjs/common";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";

/** rest-api.md §7 — static taxonomy for building form choices. */
@Controller("taxonomy")
export class TaxonomyController {
  constructor(@Inject(CONTRACTS) private readonly contracts: ContractsModule) {}

  @Get()
  @Header("Cache-Control", "public, max-age=3600")
  getTaxonomy(): unknown {
    return {
      jobFamilies: this.contracts.taxonomyEntries("job_family"),
      companySizes: this.contracts.taxonomyEntries("company_size"),
      regions: this.contracts.taxonomyEntries("region"),
      employmentTypes: this.contracts.taxonomyEntries("employment_type"),
      experienceLevels: this.contracts.taxonomyEntries("experience_level"),
    };
  }
}
