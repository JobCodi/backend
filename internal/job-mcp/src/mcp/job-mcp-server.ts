import { McpServer, McpTool } from "@theorvane/type-mcp";
import { z } from "zod";
import {
  criteriaQuerySchema,
  pageRequestSchema,
  taxonomyKindSchema,
  type CriteriaQuery,
  type PageRequest,
  type TaxonomyKind,
} from "../../../contracts/src/index.js";
import { isJobQueryPort, type JobQueryPort } from "../types.js";

const searchJobsInput = z.object({
  query: criteriaQuerySchema,
  page: pageRequestSchema.optional(),
});

const listTaxonomyInput = z.object({ kind: taxonomyKindSchema });

const getJobInput = z.object({ id: z.string().uuid() });

/**
 * TypeMCP server declaration exposing JobCodi's read-only job query surface.
 *
 * `internal/job-mcp` never knows about MikroORM/Postgres — the constructor
 * takes `unknown` and narrows with `isJobQueryPort`, per Rules.md §1.3
 * (TypeMCP's `McpServerConstructor` type requires this). root `src` supplies
 * the real `JobQueryPort` implementation through an `InstanceResolver`
 * (overview.md §3.2).
 *
 * `search_jobs`/`get_job` are declared here for the out-of-process MCP
 * transport (`GET/POST /mcp`, opt-in) but conversation-design.md §5
 * explicitly excludes them from the in-process LangChain tool set handed to
 * the discovery agent — only `count_jobs`/`list_taxonomy` are wired into
 * `internal/agent`.
 */
@McpServer({ name: "jobcodi_jobs", version: "0.1.0" })
export class JobMcpServer {
  readonly #port: JobQueryPort;

  constructor(port: unknown) {
    if (!isJobQueryPort(port)) {
      throw new TypeError("JobMcpServer requires a JobQueryPort.");
    }
    this.#port = port;
  }

  @McpTool({
    name: "count_jobs",
    description: "현재 조건(CriteriaQuery)에 맞는 예상 공고 수를 센다.",
    input: criteriaQuerySchema,
  })
  async countJobs(query: CriteriaQuery): Promise<{ readonly count: number }> {
    const count = await this.#port.count(query);
    return { count };
  }

  @McpTool({
    name: "list_taxonomy",
    description: "유효한 직군·역할·기업규모·지역·고용형태·경력 taxonomy 코드를 조회한다.",
    input: listTaxonomyInput,
  })
  async listTaxonomy({ kind }: { readonly kind: TaxonomyKind }) {
    const entries = await this.#port.taxonomy(kind);
    return { entries };
  }

  @McpTool({
    name: "search_jobs",
    description: "조건에 맞는 공고를 페이지네이션으로 검색한다.",
    input: searchJobsInput,
  })
  async searchJobs({ query, page }: { readonly query: CriteriaQuery; readonly page?: PageRequest }) {
    return this.#port.search(query, page ?? pageRequestSchema.parse({}));
  }

  @McpTool({
    name: "get_job",
    description: "공고 ID로 단건 조회한다.",
    input: getJobInput,
  })
  async getJob({ id }: { readonly id: string }) {
    return this.#port.get(id);
  }
}
