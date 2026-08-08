import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository } from "@mikro-orm/core";
import { CONTRACTS } from "../../shared/application-modules.tokens";
import type { ContractsModule } from "../../shared/application-modules.types";
import { parseOrThrow } from "../../common/utils/validate.util";
import { SessionNotFoundException } from "../../common/exceptions/domain.exception";
import { DiscoveryService } from "../discovery/discovery.service";
import { DiscoveryTurn } from "../discovery/entities/discovery-turn.entity";
import { DiscoverySession } from "./entities/discovery-session.entity";
import { assertSessionNotExpired } from "./session-lifecycle.util";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PROFILE_SESSION_TTL_MS = 3650 * 24 * 60 * 60 * 1000;
const MAX_TURNS = 5;

export interface CreateSessionResult {
  readonly sessionId: string;
  readonly status: string;
  readonly turn: unknown;
  readonly remainingTurns: number;
  readonly fallback: boolean;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    @InjectRepository(DiscoveryTurn) private readonly turnRepo: EntityRepository<DiscoveryTurn>,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    private readonly discoveryService: DiscoveryService,
  ) {}

  async createSession(goalInputRaw: unknown, ownerUserId: string | null = null): Promise<CreateSessionResult> {
    const goalInput = parseOrThrow(this.contracts.goalInputSchema, goalInputRaw);

    const session = new DiscoverySession(new Date(Date.now() + (ownerUserId === null ? SESSION_TTL_MS : PROFILE_SESSION_TTL_MS)));
    session.ownerUserId = ownerUserId;
    session.goalInput = goalInput;
    this.sessionRepo.getEntityManager().persist(session);
    await this.sessionRepo.getEntityManager().flush();

    const { turn, remainingTurns, fallback } = await this.discoveryService.startFirstTurn(session);
    return { sessionId: session.id, status: session.status, turn, remainingTurns, fallback };
  }

  async getSessionOrThrow(id: string): Promise<DiscoverySession> {
    const session = await this.sessionRepo.findOne({ id });
    if (session === null) {
      throw new SessionNotFoundException();
    }
    assertSessionNotExpired(session);
    return session;
  }

  async getSessionDto(id: string): Promise<unknown> {
    const session = await this.getSessionOrThrow(id);
    const turns = await this.turnRepo.find({ session: session.id }, { orderBy: { index: "asc" } });

    return {
      sessionId: session.id,
      status: session.status,
      goalInput: session.goalInput,
      turnIndex: session.turnIndex,
      remainingTurns: Math.max(0, MAX_TURNS - session.turnIndex),
      filledSlots: session.filledSlots,
      turns: turns
        .filter((turn) => turn.answer !== null)
        .map((turn) => ({ index: turn.index, slot: turn.slot, question: turn.question, answer: turn.answer })),
      expiresAt: session.expiresAt.toISOString(),
    };
  }
}
