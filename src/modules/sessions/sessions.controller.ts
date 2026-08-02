import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { SessionsService } from "./sessions.service";

interface CreateSessionRequest {
  readonly goalInput: unknown;
}

@Controller("sessions")
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createSession(@Body() body: CreateSessionRequest): Promise<unknown> {
    const result = await this.sessionsService.createSession(body?.goalInput);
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
