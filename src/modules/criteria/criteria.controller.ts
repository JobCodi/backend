import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { SessionAccessService } from "../sessions/session-access.service";
import { CriteriaService } from "./criteria.service";

@Controller("sessions")
export class CriteriaController {
  constructor(
    private readonly criteriaService: CriteriaService,
    private readonly sessionAccessService: SessionAccessService,
  ) {}

  @Get(":id/criteria")
  async getCriteria(@Param("id") id: string, @Headers("authorization") authorization: string | undefined): Promise<unknown> {
    await this.sessionAccessService.getSessionOrThrow(id, authorization);
    const { dto, estimatedCount } = await this.criteriaService.getLatest(id);
    return { ...dto, estimatedCount };
  }

  @Patch(":id/criteria")
  async patchCriteria(
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    const session = await this.sessionAccessService.getSessionOrThrow(id, authorization);
    const { dto, estimatedCount } = await this.criteriaService.patch(session, body);
    return { ...dto, estimatedCount };
  }

  @Post(":id/criteria/confirm")
  @HttpCode(HttpStatus.ACCEPTED)
  async confirmCriteria(@Param("id") id: string, @Headers("authorization") authorization: string | undefined): Promise<unknown> {
    const session = await this.sessionAccessService.getSessionOrThrow(id, authorization);
    const { feedId, criteriaVersion } = await this.criteriaService.confirm(session);
    return { status: "collecting", feedId, criteriaVersion };
  }
}
