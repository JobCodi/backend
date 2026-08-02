import { resolveRootEnvFile } from "./env-file.util";
import { ConfigModule } from "@nestjs/config";
import { validateEnv } from "./env.schema";

/**
 * `.env` lives at this repository's root. Resolving from `src/config` in
 * development and `dist/config` after compilation keeps lookup independent of
 * the process working directory.
 */
export const ROOT_ENV_FILE = resolveRootEnvFile(__dirname);

/** `.env.example` is the contract; `ConfigModule` validates process.env against it at bootstrap. */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ROOT_ENV_FILE,
  validate: validateEnv,
});
