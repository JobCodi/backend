import { Global, Module } from "@nestjs/common";
import { importInternalEsm } from "./dynamic-import.util";
import { AGENT, CONTRACTS, JOB_MCP } from "./esm-modules.tokens";
import type { AgentModule, ContractsModule, JobMcpModule } from "./esm-modules.types";

/**
 * Resolves `@jobcodi/contracts`, `@jobcodi/job-mcp`, and `@jobcodi/agent`
 * once at Nest bootstrap via async providers (Nest awaits a Promise
 * returned from `useFactory` before instantiating any consumer — this is
 * the NestJS-idiomatic version of the CJS/ESM boundary in overview.md
 * §3.3). Every other module injects these tokens instead of importing the
 * packages themselves, so the dynamic-import boundary lives in one place.
 */
@Global()
@Module({
  providers: [
    { provide: CONTRACTS, useFactory: (): Promise<ContractsModule> => importInternalEsm("contracts") },
    { provide: JOB_MCP, useFactory: (): Promise<JobMcpModule> => importInternalEsm("job-mcp") },
    { provide: AGENT, useFactory: (): Promise<AgentModule> => importInternalEsm("agent") },
  ],
  exports: [CONTRACTS, JOB_MCP, AGENT],
})
export class EsmModulesModule {}
