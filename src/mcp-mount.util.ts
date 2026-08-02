import type { INestApplication } from "@nestjs/common";
import type { Request as ExpressRequest, Response as ExpressResponse } from "express";
import { importEsm, importInternalEsm } from "./shared/dynamic-import.util";
import type { JobMcpModule } from "./shared/esm-modules.types";
import { JOB_QUERY_PORT } from "./modules/jobs/jobs.tokens";
import type { JobQueryPort } from "@jobcodi/job-mcp";

/**
 * Mounts `GET/POST /mcp` (rest-api.md §9) only when `MCP_HTTP_ENABLED=true`.
 * Best-effort: `@theorvane/type-mcp/http`'s `createMcpHandler` speaks the
 * Fetch API (`Request` → `Promise<Response>`), so this bridges Express's
 * req/res to it. This path has no external MCP client to verify against in
 * this environment — see the final report.
 */
export async function mountMcpIfEnabled(app: INestApplication): Promise<void> {
  const enabled = process.env["MCP_HTTP_ENABLED"] === "true";
  if (!enabled) {
    return;
  }

  const jobMcp = await importInternalEsm<JobMcpModule>("job-mcp");
  const typeMcpHttp = await importEsm<{
    createMcpHandler: (
      createServer: () => Promise<{ connect: (transport: unknown) => Promise<void> }>,
    ) => (request: Request) => Promise<Response>;
  }>("@theorvane/type-mcp/http");
  const typeMcp = await importEsm<{
    createMcpServer: (serverClass: unknown, resolver: unknown) => Promise<{ connect: (transport: unknown) => Promise<void> }>;
  }>("@theorvane/type-mcp");

  const jobQueryPort = app.get<JobQueryPort>(JOB_QUERY_PORT);

  const handler = typeMcpHttp.createMcpHandler(() =>
    typeMcp.createMcpServer(jobMcp.JobMcpServer, { resolve: () => new jobMcp.JobMcpServer(jobQueryPort) }),
  );

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.all("/mcp", (req: ExpressRequest, res: ExpressResponse) => {
    void bridgeToFetchHandler(req, res, handler);
  });
}

async function bridgeToFetchHandler(
  req: ExpressRequest,
  res: ExpressResponse,
  handler: (request: Request) => Promise<Response>,
): Promise<void> {
  const url = `${req.protocol}://${req.get("host") ?? "localhost"}${req.originalUrl}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(", "));
    }
  }

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request(url, {
    method: req.method,
    headers,
    body: hasBody ? JSON.stringify(req.body) : undefined,
  });

  const response = await handler(request);
  res.status(response.status);
  response.headers.forEach((value, key) => res.setHeader(key, value));
  const text = await response.text();
  res.send(text);
}
