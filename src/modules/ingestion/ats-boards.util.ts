import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export interface AtsBoardsConfig {
  readonly greenhouse: readonly string[];
  readonly lever: readonly string[];
}

const EMPTY_CONFIG: AtsBoardsConfig = { greenhouse: [], lever: [] };

/**
 * Loads the operator-curated `config/ats-boards.json` (ingestion.md §3.1).
 * Tries a few candidate locations because the root app may run from source or compiled output
 * (ts-node dev) or the monorepo root (built `node dist/main.js`). Missing
 * or malformed config is non-fatal — it just means greenhouse/lever stay
 * disabled, which is the safe default anyway.
 */
export function loadAtsBoardsConfig(): AtsBoardsConfig {
  const candidates = [
    resolve(process.cwd(), "config/ats-boards.json"),
    resolve(process.cwd(), "../../config/ats-boards.json"),
    resolve(process.cwd(), "../config/ats-boards.json"),
    join(__dirname, "../../../../../config/ats-boards.json"),
  ];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }
    try {
      const raw: unknown = JSON.parse(readFileSync(candidate, "utf8"));
      if (typeof raw !== "object" || raw === null) {
        continue;
      }
      const record = raw as Record<string, unknown>;
      const greenhouse = Array.isArray(record["greenhouse"])
        ? record["greenhouse"].filter((v): v is string => typeof v === "string")
        : [];
      const lever = Array.isArray(record["lever"])
        ? record["lever"].filter((v): v is string => typeof v === "string")
        : [];
      return { greenhouse, lever };
    } catch {
      continue;
    }
  }

  return EMPTY_CONFIG;
}
