import { z } from "zod";

function boolFromEnvString(defaultValue: boolean) {
  // z.coerce.boolean() would treat the string "false" as truthy (any
  // non-empty string coerces to `true`), which is wrong for .env-style
  // "true"/"false" values — so this parses the string explicitly instead.
  return z
    .string()
    .optional()
    .transform((value) => (value === undefined || value.trim().length === 0 ? defaultValue : value.trim().toLowerCase() === "true"));
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    FRONTEND_ORIGIN: z.string().optional().default(""),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
    MIKRO_ORM_DEBUG: boolFromEnvString(false),

    AI_PROVIDER: z.enum(["anthropic", "openai"]).default("anthropic"),
    AI_MODEL: z.string().optional().default(""),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    ANTHROPIC_API_KEY: z.string().optional().default(""),
    OPENAI_API_KEY: z.string().optional().default(""),

    INGEST_WORK24_API_KEY: z.string().optional().default(""),
    INGEST_SARAMIN_API_KEY: z.string().optional().default(""),

    INGEST_HTML_CRAWL_ENABLED: boolFromEnvString(false),
    INGEST_JOBKOREA_CRAWL_ENABLED: boolFromEnvString(false),
    INGEST_JASOSEOL_CRAWL_ENABLED: boolFromEnvString(false),
    INGEST_HTML_CRAWL_ALLOWLIST: z.string().optional().default(""),
    INGEST_USER_AGENT: z.string().default("JobCodiBot/0.1 (+https://jobcodi.example/bot)"),
    INGEST_MIN_INTERVAL_MS: z.coerce.number().int().positive().default(2_000),
    INGEST_MOCK_ENABLED: z.string().optional(),

    MCP_HTTP_ENABLED: boolFromEnvString(false),

    /** Legacy server-to-server token; browser admin uses a short-lived signed session instead. */
    ADMIN_TOKEN: z.string().optional().default(""),
    ADMIN_BOOTSTRAP_EMAIL: z.string().optional().default(""),
    ADMIN_BOOTSTRAP_PASSWORD: z.string().optional().default(""),
    ADMIN_SESSION_SECRET: z.string().optional().default(""),
    ADMIN_SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(3_600),

    USER_SESSION_SECRET: z.string().optional().default(""),
    USER_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    USER_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(7_776_000).default(2_592_000),
  })
  .superRefine((env, context) => {
    if (env.NODE_ENV === "production" && env.USER_SESSION_SECRET.length < 32) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "USER_SESSION_SECRET must be at least 32 characters in production.",
        path: ["USER_SESSION_SECRET"],
      });
    }
    if (env.USER_ACCESS_TOKEN_TTL_SECONDS >= env.USER_REFRESH_TOKEN_TTL_SECONDS) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "USER_ACCESS_TOKEN_TTL_SECONDS must be shorter than USER_REFRESH_TOKEN_TTL_SECONDS.",
        path: ["USER_ACCESS_TOKEN_TTL_SECONDS"],
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid environment configuration for: ${fields}`);
  }
  return parsed.data;
}
