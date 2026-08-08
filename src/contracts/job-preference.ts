import { z } from "zod";

export const JOB_PREFERENCES = ["saved", "excluded", "none"] as const;
export const jobPreferenceSchema = z.enum(JOB_PREFERENCES);
export type JobPreference = z.infer<typeof jobPreferenceSchema>;

export const feedPreferenceSchema = z.enum(["all", "saved"]);
export type FeedPreference = z.infer<typeof feedPreferenceSchema>;

export const jobPreferenceRequestSchema = z.object({
  preference: jobPreferenceSchema,
});
export type JobPreferenceRequest = z.infer<typeof jobPreferenceRequestSchema>;
