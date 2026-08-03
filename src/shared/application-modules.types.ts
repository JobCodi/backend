import type * as AgentNs from "../agent/index.js";
import type * as ContractsNs from "../contracts/index.js";
import type * as JobMcpNs from "../job-mcp/index.js";

export type ContractsModule = typeof ContractsNs;
export type JobMcpModule = typeof JobMcpNs;
export type AgentModule = typeof AgentNs;
