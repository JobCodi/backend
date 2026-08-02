import type * as ContractsNs from "@jobcodi/contracts";
import type * as JobMcpNs from "@jobcodi/job-mcp";
import type * as AgentNs from "@jobcodi/agent";

/**
 * Whole-namespace types for the three ESM-only workspace packages. Types
 * are compile-time only and always safe to import statically (Rules.md
 * §1.2) — only the runtime values need `await import()`.
 */
export type ContractsModule = typeof ContractsNs;
export type JobMcpModule = typeof JobMcpNs;
export type AgentModule = typeof AgentNs;
