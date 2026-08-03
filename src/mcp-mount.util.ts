import { createRequire } from "node:module";
import type { INestApplication } from "@nestjs/common";
import type { Request as ExpressRequest, Response as ExpressResponse } from "express";
import { JobMcpServer, type JobQueryPort } from "./job-mcp/index.js";
import { JOB_QUERY_PORT } from "./modules/jobs/jobs.tokens";

type McpServer = { readonly connect: (transport: unknown) => Promise<void> };
type FetchHandler = (request: Request) => Promise<Response>;

const cjsRequire = createRequire(__filename);
const { createMcpHandler } = cjsRequire("@theorvane/type-mcp/http") as {
  readonly createMcpHandler: (createServer: () => Promise<McpServer>) => FetchHandler;
};
const { createMcpServer } = cjsRequire("@theorvane/type-mcp/legacy") as {
  readonly createMcpServer: (
    serverClass: new (...args: readonly unknown[]) => object,
    resolver: { readonly resolve: () => object },
  ) => Promise<McpServer>;
};

/** Mounts the opt-in Streamable HTTP MCP endpoint. */
export async function mountMcpIfEnabled(app: INestApplication): Promise<void> {
  if (process.env["MCP_HTTP_ENABLED"] !== "true") return;

  const jobQueryPort = app.get<JobQueryPort>(JOB_QUERY_PORT);
  const handler = createMcpHandler(() =>
    createMcpServer(JobMcpServer, { resolve: () => new JobMcpServer(jobQueryPort) }),
  );

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.all("/mcp", (req: ExpressRequest, res: ExpressResponse) => {
    void bridgeToFetchHandler(req, res, handler);
  });
}

async function bridgeToFetchHandler(req: ExpressRequest, res: ExpressResponse, handler: FetchHandler): Promise<void> {
  const url = `${req.protocol}://${req.get("host") ?? "localhost"}${req.originalUrl}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  const response = await handler(new Request(url, {
    method: req.method,
    headers,
    body: req.method !== "GET" && req.method !== "HEAD" ? JSON.stringify(req.body) : undefined,
  }));
  res.status(response.status);
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.send(await response.text());
}
