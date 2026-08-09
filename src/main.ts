import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { AppModule } from "./app.module";
import { allowedFrontendOrigins, allowedHttpMethods } from "./config/cors.config";
import { GlobalExceptionFilter } from "./common/filters/http-exception.filter";
import { mountMcpIfEnabled } from "./mcp-mount.util";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    cors: {
      origin: allowedFrontendOrigins(process.env["FRONTEND_ORIGIN"]),
      methods: allowedHttpMethods(),
      allowedHeaders: ["Content-Type", "Authorization"],
    },
  });

  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new GlobalExceptionFilter());
  // Request body validation happens per-route against @jobcodi/contracts
  // zod schemas (common/utils/validate.util.ts) — those schemas can only be
  // loaded at runtime via the async CONTRACTS provider (Rules.md §1.2), so
  // there's no synchronous class-validator DTO to hang a global pipe off.

  await mountMcpIfEnabled(app);

  const port = process.env["PORT"] ?? 4000;
  await app.listen(port);
  Logger.log(`JobCodi API listening on port ${port}`, "Bootstrap");
}

bootstrap().catch((error: unknown) => {
  console.error("Fatal error during bootstrap:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
