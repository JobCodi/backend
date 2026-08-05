import { Inject, Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import { LockMode } from "@mikro-orm/core";
import type { EntityManager, EntityRepository } from "@mikro-orm/core";
import type { CriteriaPatch } from "@jobcodi/contracts";
import type { DiscoveryAgentInput, DiscoveryHistoryEntry, DiscoverySlot } from "@jobcodi/agent";
import type { JobQueryPort } from "@jobcodi/job-mcp";
import { AGENT, CONTRACTS } from "../../shared/application-modules.tokens";
import type { AgentModule, ContractsModule } from "../../shared/application-modules.types";
import { JOB_QUERY_PORT } from "../jobs/jobs.tokens";
import { JobsService } from "../jobs/jobs.service";
import { CriteriaService } from "../criteria/criteria.service";
import { DiscoverySession } from "../sessions/entities/discovery-session.entity";
import { assertSessionStatus } from "../sessions/session-lifecycle.util";
import { TurnBudgetExceededException, SessionStateInvalidException, ValidationFailedException } from "../../common/exceptions/domain.exception";
import { z } from "zod";
import { parseOrThrow } from "../../common/utils/validate.util";
import { DiscoveryTurn } from "./entities/discovery-turn.entity";
import { discoveryInputViolation } from "./discovery-input.guard";

const MAX_TURNS = 5;

const answerRequestSchema = z
  .object({
    turnIndex: z.number().int().min(1).max(MAX_TURNS),
    answer: z.string().trim().min(1).max(500).nullish(),
    choiceValue: z.string().min(1).max(64).nullish(),
  })
  .refine((value) => (value.answer ?? null) !== null || (value.choiceValue ?? null) !== null, {
    message: "answer 또는 choiceValue 중 하나는 필요합니다.",
  });

export type SubmitTurnResult =
  | { readonly status: "interviewing"; readonly turn: unknown; readonly remainingTurns: number }
  | { readonly status: "criteria_ready"; readonly criteria: unknown; readonly estimatedCount: number };

function diffPatch(before: CriteriaPatch, after: CriteriaPatch): CriteriaPatch {
  const result: CriteriaPatch = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof CriteriaPatch>;
  for (const key of keys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      Object.assign(result, { [key]: after[key] });
    }
  }
  return result;
}

@Injectable()
export class DiscoveryService {
  constructor(
    @InjectRepository(DiscoveryTurn) private readonly turnRepo: EntityRepository<DiscoveryTurn>,
    @InjectRepository(DiscoverySession) private readonly sessionRepo: EntityRepository<DiscoverySession>,
    @Inject(AGENT) private readonly agentModule: AgentModule,
    @Inject(CONTRACTS) private readonly contracts: ContractsModule,
    @Inject(JOB_QUERY_PORT) private readonly jobQueryPort: JobQueryPort,
    private readonly jobsService: JobsService,
    private readonly criteriaService: CriteriaService,
  ) {}

  private buildAgent() {
    return this.agentModule.createDiscoveryAgent({ jobQueryPort: this.jobQueryPort });
  }

  private async history(session: DiscoverySession, em: EntityManager): Promise<DiscoveryHistoryEntry[]> {
    const rows = await em.find(DiscoveryTurn, { session: session.id, answer: { $ne: null } }, { orderBy: { index: "asc" } });
    return rows.map((row) => ({
      index: row.index,
      slot: row.slot as DiscoverySlot,
      question: row.question,
      answer: row.answer ?? "",
    }));
  }

  async startFirstTurn(session: DiscoverySession): Promise<{ readonly turn: unknown; readonly remainingTurns: number; readonly fallback: boolean }> {
    const input: DiscoveryAgentInput = {
      goalInput: session.goalInput as DiscoveryAgentInput["goalInput"],
      turnIndex: 0,
      filledSlots: [],
      criteriaDraft: {},
      criteriaSources: {},
      history: [],
      latestAnswer: null,
      mustCommit: false,
    };

    const outcome = await this.buildAgent().runTurn(input);
    if (outcome.kind !== "turn") {
      // The agent should never commit on turn 0; guard against a
      // malformed real-LLM response rather than silently dropping data.
      throw new SessionStateInvalidException("초기 질문을 생성하지 못했습니다.");
    }

    const row = new DiscoveryTurn();
    row.session = session;
    row.index = outcome.turn.index;
    row.slot = outcome.turn.slot;
    row.question = outcome.turn.question;
    row.choices = outcome.turn.choices;
    this.turnRepo.getEntityManager().persist(row);
    await this.turnRepo.getEntityManager().flush();

    return { turn: outcome.turn, remainingTurns: MAX_TURNS - session.turnIndex, fallback: outcome.fallback };
  }

  private async replaySubmittedTurn(session: DiscoverySession, turnIndex: number, em: EntityManager): Promise<SubmitTurnResult & { readonly fallback: false }> {
    const answeredTurn = await em.findOne(DiscoveryTurn, { session: session.id, index: turnIndex });
    if (answeredTurn?.answer === null || answeredTurn === null) {
      throw new SessionStateInvalidException("재전송할 완료 턴을 찾을 수 없습니다.");
    }
    if (session.status !== "interviewing") {
      throw new SessionStateInvalidException("완료된 대화 결과는 세션 조회로 확인해주세요.");
    }

    const nextTurn = await em.findOne(DiscoveryTurn, { session: session.id, index: turnIndex + 1 });
    if (nextTurn === null) {
      throw new SessionStateInvalidException("재전송할 다음 턴을 찾을 수 없습니다.");
    }
    const choices = nextTurn.choices as readonly unknown[];
    return {
      status: "interviewing",
      turn: {
        index: nextTurn.index,
        slot: nextTurn.slot,
        question: nextTurn.question,
        choices,
        allowsFreeText: choices.length === 0,
      },
      remainingTurns: Math.max(0, MAX_TURNS - turnIndex),
      fallback: false,
    };
  }

  async submitAnswer(session: DiscoverySession, rawAnswer: unknown): Promise<SubmitTurnResult & { readonly fallback: boolean }> {
    const answerBody = parseOrThrow(answerRequestSchema, rawAnswer);
    return this.turnRepo.getEntityManager().transactional(async (em) => {
      const lockedSession = await em.findOne(DiscoverySession, { id: session.id }, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (lockedSession === null) {
        throw new SessionStateInvalidException("세션을 찾을 수 없습니다.");
      }
      return this.submitAnswerWithinTransaction(lockedSession, answerBody, em);
    });
  }

  private async submitAnswerWithinTransaction(
    session: DiscoverySession,
    answerBody: z.infer<typeof answerRequestSchema>,
    em: EntityManager,
  ): Promise<SubmitTurnResult & { readonly fallback: boolean }> {
    if (session.status === "criteria_ready" && answerBody.turnIndex === session.turnIndex) {
      const latest = await this.criteriaService.getLatest(session.id);
      return { status: "criteria_ready", criteria: latest.dto, estimatedCount: latest.estimatedCount, fallback: false };
    }
    assertSessionStatus(session, "interviewing", "현재 상태에서는 답변을 제출할 수 없습니다.");
    if (session.turnIndex >= MAX_TURNS) {
      throw new TurnBudgetExceededException();
    }
    if (answerBody.turnIndex <= session.turnIndex) {
      return this.replaySubmittedTurn(session, answerBody.turnIndex, em);
    }
    if (answerBody.turnIndex !== session.turnIndex + 1) {
      throw new SessionStateInvalidException("현재 질문의 turnIndex와 일치하지 않습니다.");
    }
    const pendingIndex = session.turnIndex + 1;
    const pendingTurn = await em.findOne(DiscoveryTurn, { session: session.id, index: pendingIndex });
    if (pendingTurn === null) {
      throw new SessionStateInvalidException("진행 중인 턴을 찾을 수 없습니다.");
    }

    const choiceValue = answerBody.choiceValue ?? null;
    const matchedChoice = (pendingTurn.choices as { value: string; label: string }[] | null)?.find(
      (choice) => choice.value === choiceValue,
    );
    if (choiceValue !== null && matchedChoice === undefined) {
      throw new ValidationFailedException([{ field: "choiceValue", message: "현재 질문에서 선택할 수 없는 값입니다." }]);
    }
    const text = answerBody.answer ?? matchedChoice?.label ?? choiceValue ?? "";
    const violation = discoveryInputViolation(pendingTurn.slot as DiscoverySlot, answerBody.answer ?? null);
    if (violation !== null) {
      throw new ValidationFailedException([{ field: "answer", message: violation }]);
    }

    const historyEntries = await this.history(session, em);

    const input: DiscoveryAgentInput = {
      goalInput: session.goalInput as DiscoveryAgentInput["goalInput"],
      turnIndex: pendingIndex,
      filledSlots: session.filledSlots as DiscoverySlot[],
      criteriaDraft: (session.criteriaDraft as CriteriaPatch) ?? {},
      criteriaSources: session.criteriaSources as DiscoveryAgentInput["criteriaSources"],
      history: historyEntries,
      latestAnswer: { slot: pendingTurn.slot as DiscoverySlot, text, choiceValue },
      mustCommit: pendingIndex >= MAX_TURNS,
    };

    const outcome = await this.buildAgent().runTurn(input);
    if (pendingIndex >= MAX_TURNS && outcome.kind !== "criteria_ready") {
      throw new SessionStateInvalidException("마지막 답변 뒤에는 검색 조건이 확정되어야 합니다.");
    }

    pendingTurn.answer = text;

    if (outcome.kind === "turn") {
      pendingTurn.criteriaPatch = diffPatch(input.criteriaDraft, outcome.criteriaDraft);
      em.persist(pendingTurn);

      const nextRow = new DiscoveryTurn();
      nextRow.session = session;
      nextRow.index = outcome.turn.index;
      nextRow.slot = outcome.turn.slot;
      nextRow.question = outcome.turn.question;
      nextRow.choices = outcome.turn.choices;
      em.persist(nextRow);

      session.turnIndex = pendingIndex;
      session.criteriaDraft = outcome.criteriaDraft;
      session.criteriaSources = outcome.criteriaSources;
      session.filledSlots = [...outcome.filledSlots];
      em.persist(session);
      await em.flush();

      return { status: "interviewing", turn: outcome.turn, remainingTurns: MAX_TURNS - pendingIndex, fallback: outcome.fallback };
    }

    // The commit outcome doesn't expose an intermediate draft to diff
    // against — the final `SearchCriteria` is stored on the new
    // `search_criteria` version row instead, so this is left empty.
    pendingTurn.criteriaPatch = {};
    em.persist(pendingTurn);
    session.turnIndex = pendingIndex;
    session.status = "criteria_ready";
    em.persist(session);
    await em.flush();

    const versionEntity = await this.criteriaService.createInitialVersion(
      session,
      outcome.criteria,
      outcome.sources,
      outcome.rationale,
      outcome.unfilledSlots,
    );
    const estimatedCount = await this.jobsService.count(this.contracts.queryFromCriteria(outcome.criteria));

    return {
      status: "criteria_ready",
      criteria: this.criteriaService.toDto(versionEntity),
      estimatedCount,
      fallback: outcome.fallback,
    };
  }
}
