import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { SessionAccessService } from "../sessions/session-access.service";
import { DiscoveryService } from "./discovery.service";

@Controller("sessions")
export class DiscoveryController {
  constructor(
    private readonly discoveryService: DiscoveryService,
    private readonly sessionAccessService: SessionAccessService,
  ) {}

  @Post(":id/turns")
  @HttpCode(HttpStatus.OK)
  async submitTurn(
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    const session = await this.sessionAccessService.getSessionOrThrow(id, authorization);

    const result = await this.discoveryService.submitAnswer(session, body);
    if (result.status === "interviewing") {
      return { status: result.status, turn: result.turn, remainingTurns: result.remainingTurns };
    }
    return { status: result.status, criteria: result.criteria, estimatedCount: result.estimatedCount };
  }
}
