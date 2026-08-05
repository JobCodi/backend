import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { SessionNotFoundException } from "../../common/exceptions/domain.exception";
import { assertSessionNotExpired } from "../sessions/session-lifecycle.util";
import { DiscoveryService } from "./discovery.service";

@Controller("sessions")
export class DiscoveryController {
  constructor(
    private readonly discoveryService: DiscoveryService,
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
  ) {}

  @Post(":id/turns")
  @HttpCode(HttpStatus.OK)
  async submitTurn(@Param("id") id: string, @Body() body: unknown): Promise<unknown> {
    const session = await this.sessionRepo.findOne({ id });
    if (session === null) {
      throw new SessionNotFoundException();
    }
    assertSessionNotExpired(session);

    const result = await this.discoveryService.submitAnswer(session, body);
    if (result.status === "interviewing") {
      return { status: result.status, turn: result.turn, remainingTurns: result.remainingTurns };
    }
    return { status: result.status, criteria: result.criteria, estimatedCount: result.estimatedCount };
  }
}
