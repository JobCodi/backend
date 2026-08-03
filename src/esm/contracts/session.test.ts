import { describe, expect, it } from "vitest";
import {
  createSessionRequestSchema,
  createSessionResponseSchema,
  sessionSnapshotSchema,
} from "./index.js";

const validGoalInput = {
  companySizes: ["MID"],
  jobFamily: "DEV",
  roles: ["BACKEND"],
  experienceLevel: "ENTRY",
  regions: ["SEOUL"],
  employmentTypes: ["FULL_TIME"],
  targetStartAt: "WITHIN_3M",
};

describe("discovery session contracts", () => {
  it("accepts a session creation request with a valid goal input", () => {
    const result = createSessionRequestSchema.safeParse({ goalInput: validGoalInput });

    expect(result.success).toBe(true);
  });

  it("requires the goalInput wrapper for session creation", () => {
    const result = createSessionRequestSchema.safeParse(validGoalInput);

    expect(result.success).toBe(false);
  });

  it("accepts the first discovery question returned after session creation", () => {
    const result = createSessionResponseSchema.safeParse({
      sessionId: "018f1ab2-3b5d-7c9e-8f01-123456789abc",
      status: "interviewing",
      turn: {
        index: 1,
        slot: "role_detail",
        question: "개발 직군 안에서도 어떤 쪽에 가장 끌리세요?",
        choices: [
          { value: "BACKEND", label: "서버·API" },
          { value: "__unsure__", label: "아직 모르겠어요" },
        ],
        allowsFreeText: true,
      },
      remainingTurns: 4,
    });

    expect(result.success).toBe(true);
  });

  it("rejects a session snapshot whose completed turn count exceeds the five-turn limit", () => {
    const result = sessionSnapshotSchema.safeParse({
      sessionId: "018f1ab2-3b5d-7c9e-8f01-123456789abc",
      status: "interviewing",
      goalInput: validGoalInput,
      turnIndex: 6,
      remainingTurns: 0,
      filledSlots: ["role_detail"],
      turns: [],
      expiresAt: "2026-08-01T02:00:00.000Z",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an interviewing snapshot when remaining turns disagree with the completed turn index", () => {
    const result = sessionSnapshotSchema.safeParse({
      sessionId: "018f1ab2-3b5d-7c9e-8f01-123456789abc",
      status: "interviewing",
      goalInput: validGoalInput,
      turnIndex: 2,
      remainingTurns: 4,
      filledSlots: ["role_detail", "skills"],
      turns: [
        {
          index: 1,
          slot: "role_detail",
          question: "어떤 개발 업무를 선호하세요?",
          answer: "서버·API",
        },
        {
          index: 2,
          slot: "skills",
          question: "사용 가능한 기술을 알려주세요.",
          answer: "Java와 Spring",
        },
      ],
      expiresAt: "2026-08-01T02:00:00.000Z",
    });

    expect(result.success).toBe(false);
  });
});
