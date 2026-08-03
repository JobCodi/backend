import { Global, Module } from "@nestjs/common";
import * as agent from "../agent/index.js";
import * as contracts from "../contracts/index.js";
import * as jobMcp from "../job-mcp/index.js";
import { AGENT, CONTRACTS, JOB_MCP } from "./application-modules.tokens";

@Global()
@Module({
  providers: [
    { provide: CONTRACTS, useValue: contracts },
    { provide: JOB_MCP, useValue: jobMcp },
    { provide: AGENT, useValue: agent },
  ],
  exports: [CONTRACTS, JOB_MCP, AGENT],
})
export class ApplicationModulesModule {}
