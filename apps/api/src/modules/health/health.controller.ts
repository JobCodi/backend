import { Controller, Get } from "@nestjs/common";
import { EntityManager } from "@mikro-orm/postgresql";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../../config/env.schema";

/**
 * rest-api.md §8 — `ai.reachable` reports whether credentials are
 * configured, not a live provider probe. Health checks shouldn't burn LLM
 * API calls on every hit, and that's consistent with how the rest of the
 * app treats missing credentials as a config-only "disabled" signal
 * (`SourceAdapter.isEnabled()`, `hasCredentials()`).
 */
@Controller("health")
export class HealthController {
  constructor(
    private readonly em: EntityManager,
    private readonly configService: ConfigService<EnvConfig, true>,
  ) {}

  @Get()
  async getHealth(): Promise<{ status: string; db: string; ai: { provider: string; reachable: boolean } }> {
    let db = "ok";
    try {
      await this.em.getConnection().execute("select 1");
    } catch {
      db = "error";
    }

    const provider = this.configService.get("AI_PROVIDER", { infer: true });
    const anthropicKey = this.configService.get("ANTHROPIC_API_KEY", { infer: true });
    const openaiKey = this.configService.get("OPENAI_API_KEY", { infer: true });
    const reachable = provider === "anthropic" ? anthropicKey.length > 0 : openaiKey.length > 0;

    return { status: db === "ok" ? "ok" : "degraded", db, ai: { provider, reachable } };
  }
}
