import { resolve } from "node:path";

/** Resolves the repository-root `.env` from either `src/config` or `dist/config`. */
export function resolveRootEnvFile(configDirectory: string): string {
  return resolve(configDirectory, "../../.env");
}
