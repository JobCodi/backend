import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SessionNotFoundException } from "../../common/exceptions/domain.exception";
import { assertSessionNotExpired } from "../sessions/session-lifecycle.util";
import { CriteriaService } from "./criteria.service";

@Controller("sessions")
export class CriteriaController {
  constructor(
    private readonly criteriaService: CriteriaService,
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
  ) {}

  private async getSessionOrThrow(id: string): Promise<DiscoverySession> {
    const session = await this.sessionRepo.findOne({ id });
    if (session === null) {
      throw new SessionNotFoundException();
    }
    assertSessionNotExpired(session);
    return session;
  }

  @Get(":id/criteria")
  async getCriteria(@Param("id") id: string): Promise<unknown> {
    await this.getSessionOrThrow(id);
    const { dto, estimatedCount } = await this.criteriaService.getLatest(id);
    return { ...dto, estimatedCount };
  }

  @Patch(":id/criteria")
  async patchCriteria(@Param("id") id: string, @Body() body: unknown): Promise<unknown> {
    const session = await this.getSessionOrThrow(id);
    const { dto, estimatedCount } = await this.criteriaService.patch(session, body);
    return { ...dto, estimatedCount };
  }

  @Post(":id/criteria/confirm")
  @HttpCode(HttpStatus.ACCEPTED)
  async confirmCriteria(@Param("id") id: string): Promise<unknown> {
    const session = await this.getSessionOrThrow(id);
    const { feedId, criteriaVersion } = await this.criteriaService.confirm(session);
    return { status: "collecting", feedId, criteriaVersion };
  }

  @Get(":id/criteria/history")
  async getHistory(@Param("id") id: string): Promise<unknown> {
    await this.getSessionOrThrow(id);
    return await this.criteriaService.getHistory(id);
  }

  @Post(":id/criteria/revert")
  @HttpCode(HttpStatus.CREATED)
  async revertCriteria(@Param("id") id: string, @Body() body: { targetVersion: number }): Promise<unknown> {
    const session = await this.getSessionOrThrow(id);
    return await this.criteriaService.revert(session.id, body.targetVersion);
  }
}
