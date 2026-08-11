import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { UserAuthService } from "../user-auth/user-auth.service";
import { SessionAccessService } from "./session-access.service";
import { SessionsService } from "./sessions.service";

interface CreateSessionRequest {
  readonly goalInput: unknown;
}

@Controller("sessions")
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly userAuthService: UserAuthService,
    private readonly sessionAccessService: SessionAccessService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createSession(
    @Body() body: CreateSessionRequest,
    @Headers("authorization") authorization: string | undefined,
  ): Promise<unknown> {
    const user = await this.userAuthService.authenticateOptional(authorization);
    const result = await this.sessionsService.createSession(body?.goalInput, user?.id ?? null);
    return {
      sessionId: result.sessionId,
      status: result.status,
      turn: result.turn,
      remainingTurns: result.remainingTurns,
      ...(result.fallback ? { fallback: true } : {}),
    };
  }

  @Get(":id")
  async getSession(@Param("id") id: string, @Headers("authorization") authorization: string | undefined): Promise<unknown> {
    await this.sessionAccessService.getSessionOrThrow(id, authorization);
    return this.sessionsService.getSessionDto(id);
  }
}
