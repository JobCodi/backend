import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { UserAuthService } from "../user-auth/user-auth.service";
import { SessionsService } from "./sessions.service";

interface CreateSessionRequest {
  readonly goalInput: unknown;
}

@Controller("sessions")
export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly userAuthService: UserAuthService,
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
  async getSession(@Param("id") id: string): Promise<unknown> {
    return this.sessionsService.getSessionDto(id);
  }
}
