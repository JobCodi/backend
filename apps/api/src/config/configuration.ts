import { resolve } from "node:path";
import { ConfigModule } from "@nestjs/config";
import { validateEnv } from "./env.schema";

/**
 * `.env` lives at the monorepo root, but `ConfigModule`'s default envFilePath
 * is relative to `process.cwd()` — which is `apps/api/` when this app is
 * started via `npm run <script> --workspace @jobcodi/api`, not the repo root.
 * `__dirname` at runtime is always `apps/api/dist/config` (the compiled
 * output), so resolving from there is cwd-independent.
 */
const ROOT_ENV_FILE = resolve(__dirname, "../../../../.env");

/** `.env.example` is the contract; `ConfigModule` validates process.env against it at bootstrap. */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ROOT_ENV_FILE,
  validate: validateEnv,
});
