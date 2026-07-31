import { initChatModel } from "langchain";

export type AiProvider = "anthropic" | "openai";

export interface LlmConfig {
  readonly provider: AiProvider;
  readonly model: string | null;
  readonly timeoutMs: number;
  readonly anthropicApiKey: string | null;
  readonly openaiApiKey: string | null;
}

const DEFAULT_MODEL_BY_PROVIDER: Readonly<Record<AiProvider, string>> = {
  anthropic: "claude-sonnet-4-5",
  openai: "gpt-4.1-mini",
};

function nonEmpty(value: string | undefined): string | null {
  return value !== undefined && value.trim().length > 0 ? value.trim() : null;
}

/** Reads the `.env.example`-documented LLM configuration contract. */
export function resolveLlmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const provider: AiProvider = env["AI_PROVIDER"] === "openai" ? "openai" : "anthropic";
  const timeoutMs = Number.parseInt(env["AI_TIMEOUT_MS"] ?? "", 10);
  return {
    provider,
    model: nonEmpty(env["AI_MODEL"]),
    timeoutMs: Number.isNaN(timeoutMs) || timeoutMs <= 0 ? 30_000 : timeoutMs,
    anthropicApiKey: nonEmpty(env["ANTHROPIC_API_KEY"]),
    openaiApiKey: nonEmpty(env["OPENAI_API_KEY"]),
  };
}

/** Config-only check — never touches the network (mirrors SourceAdapter.isEnabled()). */
export function hasCredentials(config: LlmConfig): boolean {
  return config.provider === "anthropic" ? config.anthropicApiKey !== null : config.openaiApiKey !== null;
}

/**
 * Composes `initChatModel("<provider>:<model>")` per `.env.example`'s
 * documented convention. Only called once `hasCredentials()` is true.
 */
export async function loadChatModel(config: LlmConfig): Promise<Awaited<ReturnType<typeof initChatModel>>> {
  const modelId = config.model ?? DEFAULT_MODEL_BY_PROVIDER[config.provider];
  return initChatModel(`${config.provider}:${modelId}`);
}
