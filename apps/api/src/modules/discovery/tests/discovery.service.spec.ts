import { SessionStateInvalidException, TurnBudgetExceededException, ValidationFailedException } from "../../../common/exceptions/domain.exception";
import { DiscoveryService } from "../discovery.service";
import { DiscoverySession } from "../../sessions/entities/discovery-session.entity";
import { DiscoveryTurn } from "../entities/discovery-turn.entity";

function makeTurnRepo(pending: DiscoveryTurn | null, history: DiscoveryTurn[] = []) {
  const em = { persist: jest.fn(), flush: jest.fn().mockResolvedValue(undefined) };
  return {
    getEntityManager: () => em,
    findOne: jest.fn().mockResolvedValue(pending),
    find: jest.fn().mockResolvedValue(history),
  };
}

function makeSession(status: string, turnIndex: number): DiscoverySession {
  const session = new DiscoverySession(new Date(Date.now() + 60_000));
  session.status = status;
  session.turnIndex = turnIndex;
  session.filledSlots = [];
  session.criteriaDraft = {};
  session.criteriaSources = {};
  return session;
}

describe("DiscoveryService.submitAnswer — session state machine", () => {
  it("rejects submitting an answer when the session is not interviewing (409)", async () => {
    const turnRepo = makeTurnRepo(null);
    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      { createDiscoveryAgent: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const session = makeSession("criteria_ready", 5);
    await expect(service.submitAnswer(session, { choiceValue: "BACKEND" })).rejects.toBeInstanceOf(SessionStateInvalidException);
  });

  it("rejects once the 5-turn budget is exhausted (422)", async () => {
    const turnRepo = makeTurnRepo(null);
    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      { createDiscoveryAgent: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const session = makeSession("interviewing", 5);
    await expect(service.submitAnswer(session, { choiceValue: "BACKEND" })).rejects.toBeInstanceOf(TurnBudgetExceededException);
  });

  it("rejects a choice value not offered by the pending turn", async () => {
    const pendingTurn = Object.assign(new DiscoveryTurn(), {
      index: 1,
      slot: "role_detail",
      question: "?",
      choices: [{ value: "BACKEND", label: "백엔드" }],
      answer: null,
      criteriaPatch: {},
    });
    const turnRepo = makeTurnRepo(pendingTurn, []);
    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      { createDiscoveryAgent: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const session = makeSession("interviewing", 0);

    await expect(service.submitAnswer(session, { choiceValue: "UNLISTED" })).rejects.toBeInstanceOf(ValidationFailedException);
    expect(pendingTurn.answer).toBeNull();
  });

  it("advances turnIndex and persists a new turn row on a normal answer", async () => {
    const pendingTurn = Object.assign(new DiscoveryTurn(), {
      index: 1,
      slot: "role_detail",
      question: "?",
      choices: [{ value: "BACKEND", label: "백엔드" }],
      answer: null,
      criteriaPatch: {},
    });
    const turnRepo = makeTurnRepo(pendingTurn, []);

    const runTurn = jest.fn().mockResolvedValue({
      kind: "turn",
      turn: { index: 2, slot: "skills", question: "?", choices: [], allowsFreeText: true },
      criteriaDraft: { roles: ["BACKEND"] },
      criteriaSources: { roles: { origin: "turn", turnIndex: 1 } },
      filledSlots: ["role_detail"],
      fallback: true,
    });
    const agentModule = { createDiscoveryAgent: () => ({ runTurn }) };

    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      agentModule as never,
      {} as never,
      {} as never,
      { count: jest.fn() } as never,
      { createInitialVersion: jest.fn() } as never,
    );

    const session = makeSession("interviewing", 0);
    const result = await service.submitAnswer(session, { choiceValue: "BACKEND" });

    expect(result.status).toBe("interviewing");
    expect(session.turnIndex).toBe(1);
    expect(session.filledSlots).toEqual(["role_detail"]);
    expect(pendingTurn.answer).toBe("백엔드");
    expect(runTurn).toHaveBeenCalledTimes(1);
  });

  it("rejects a sixth question when the fifth turn does not produce criteria", async () => {
    const pendingTurn = Object.assign(new DiscoveryTurn(), {
      index: 5,
      slot: "priorities",
      question: "?",
      choices: [],
      answer: null,
      criteriaPatch: {},
    });
    const turnRepo = makeTurnRepo(pendingTurn, []);
    const runTurn = jest.fn().mockResolvedValue({
      kind: "turn",
      turn: { index: 6, slot: "role_detail", question: "?", choices: [], allowsFreeText: true },
      criteriaDraft: {},
      criteriaSources: {},
      filledSlots: [],
      fallback: false,
    });
    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      { createDiscoveryAgent: () => ({ runTurn }) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const session = makeSession("interviewing", 4);

    await expect(service.submitAnswer(session, { answer: "기술 적합도" })).rejects.toBeInstanceOf(SessionStateInvalidException);
    expect(session.turnIndex).toBe(4);
    expect(pendingTurn.answer).toBeNull();
    expect(turnRepo.getEntityManager().flush).not.toHaveBeenCalled();
  });

  it("commits to criteria_ready and creates the initial criteria version when the agent signals commit", async () => {
    const pendingTurn = Object.assign(new DiscoveryTurn(), {
      index: 5,
      slot: "priorities",
      question: "?",
      choices: [],
      answer: null,
      criteriaPatch: {},
    });
    const turnRepo = makeTurnRepo(pendingTurn, []);

    const commitCriteria = {
      companySizes: ["MID"],
      jobFamily: "DEV",
      roles: ["BACKEND"],
      experienceLevel: "ENTRY",
      regions: [],
      employmentTypes: [],
      techStack: [],
      keywords: [],
      excludeKeywords: [],
      salaryMin: null,
      weights: { techMatch: 25, roleMatch: 25, regionMatch: 25, freshness: 25 },
    };
    const runTurn = jest.fn().mockResolvedValue({
      kind: "criteria_ready",
      criteria: commitCriteria,
      sources: {},
      rationale: "done",
      unfilledSlots: [],
      fallback: true,
    });
    const agentModule = { createDiscoveryAgent: () => ({ runTurn }) };
    const criteriaService = {
      createInitialVersion: jest.fn().mockResolvedValue({ version: 1, payload: commitCriteria, sources: {}, rationale: "done", unfilledSlots: [] }),
      toDto: jest.fn().mockReturnValue({ version: 1 }),
    };
    const contracts = { queryFromCriteria: (c: unknown) => c };
    const jobsService = { count: jest.fn().mockResolvedValue(120) };

    const service = new DiscoveryService(
      turnRepo as never,
      {} as never,
      agentModule as never,
      contracts as never,
      {} as never,
      jobsService as never,
      criteriaService as never,
    );

    const session = makeSession("interviewing", 4);
    const result = await service.submitAnswer(session, { answer: "기술 적합도" });

    expect(result.status).toBe("criteria_ready");
    expect(session.status).toBe("criteria_ready");
    expect(session.turnIndex).toBe(5);
    expect(criteriaService.createInitialVersion).toHaveBeenCalledWith(session, commitCriteria, {}, "done", []);
  });
});
