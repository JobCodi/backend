import { z } from "zod";
import { goalInputSchema } from "./criteria.js";
import { sessionStatusSchema } from "./enums.js";

export const MAX_DISCOVERY_TURNS = 5;

export const DISCOVERY_SLOTS = [
  "role_detail",
  "skills",
  "company_character",
  "dealbreakers",
  "priorities",
] as const;
export const discoverySlotSchema = z.enum(DISCOVERY_SLOTS);
export type DiscoverySlot = z.infer<typeof discoverySlotSchema>;

export const discoveryChoiceSchema = z.object({
  value: z.string().trim().min(1),
  label: z.string().trim().min(1),
});
export type DiscoveryChoice = z.infer<typeof discoveryChoiceSchema>;

export const discoveryTurnSchema = z.object({
  index: z.number().int().min(1).max(MAX_DISCOVERY_TURNS),
  slot: discoverySlotSchema,
  question: z.string().trim().min(1),
  choices: z.array(discoveryChoiceSchema).min(1).max(6),
  allowsFreeText: z.boolean(),
  fallback: z.boolean().optional(),
});
export type DiscoveryTurn = z.infer<typeof discoveryTurnSchema>;

export const createSessionRequestSchema = z.object({
  goalInput: goalInputSchema,
});
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const createSessionResponseSchema = z.object({
  sessionId: z.string().uuid(),
  status: z.literal("interviewing"),
  turn: discoveryTurnSchema,
  remainingTurns: z.number().int().min(0).max(MAX_DISCOVERY_TURNS - 1),
});
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;

export const completedDiscoveryTurnSchema = z.object({
  index: z.number().int().min(1).max(MAX_DISCOVERY_TURNS),
  slot: discoverySlotSchema,
  question: z.string().trim().min(1),
  answer: z.string().trim().min(1),
});
export type CompletedDiscoveryTurn = z.infer<typeof completedDiscoveryTurnSchema>;

export const sessionSnapshotSchema = z
  .object({
    sessionId: z.string().uuid(),
    status: sessionStatusSchema,
    goalInput: goalInputSchema,
    turnIndex: z.number().int().min(0).max(MAX_DISCOVERY_TURNS),
    remainingTurns: z.number().int().min(0).max(MAX_DISCOVERY_TURNS),
    filledSlots: z.array(discoverySlotSchema).max(MAX_DISCOVERY_TURNS),
    turns: z.array(completedDiscoveryTurnSchema).max(MAX_DISCOVERY_TURNS),
    expiresAt: z.iso.datetime(),
  })
  .superRefine((value, ctx) => {
    if (value.remainingTurns !== MAX_DISCOVERY_TURNS - value.turnIndex) {
      ctx.addIssue({
        code: "custom",
        path: ["remainingTurns"],
        message: "남은 턴 수는 완료된 턴 수와 일치해야 합니다.",
      });
    }
  });
export type SessionSnapshot = z.infer<typeof sessionSnapshotSchema>;
