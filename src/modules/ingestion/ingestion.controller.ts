import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Inject } from "@nestjs/common";
import type { EnvConfig } from "../../config/env.schema";
import { AdminUnauthorizedException } from "../../common/exceptions/domain.exception";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { parseOrThrow } from "../../common/utils/validate.util";
import { IngestionService } from "./ingestion.service";

interface ManualRunRequest {
  readonly sourceId?: string;
  readonly query?: unknown;
}

/** rest-api.md §8 — `GET /ingestion/sources` is public-safe; `POST /ingestion/runs` is admin-gated. */
@Controller("ingestion")
export class IngestionController {
  constructor(
    private readonly ingestionService: IngestionService,
    private readonly configService: ConfigService<EnvConfig, true>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
  ) {}

  @Get("sources")
  getSources(): { readonly sources: unknown } {
    return { sources: this.ingestionService.listSources() };
  }

  @Post("runs")
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerRun(
    @Headers("x-admin-token") token: string | undefined,
    @Body() body: ManualRunRequest,
  ): Promise<{ readonly status: string }> {
    const adminToken = this.configService.get("ADMIN_TOKEN", { infer: true });
    if (adminToken.length === 0 || token !== adminToken) {
      throw new AdminUnauthorizedException();
    }

    const query = parseOrThrow(this.contracts.criteriaQuerySchema, body.query ?? {});
    await this.ingestionService.collectFor(query, "manual");
    return { status: "accepted" };
  }
}
