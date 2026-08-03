import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const nativeDynamicImport = new Function(
  "specifier",
  "return import(specifier);",
) as (specifier: string) => Promise<unknown>;

type InternalEsmModule = "contracts" | "job-mcp" | "agent";

export function resolveInternalEsmEntry(module: InternalEsmModule, currentDirectory: string): string {
  const compiledFromCurrentDirectory = join(currentDirectory, "..", "esm", module, "index.js");
  if (existsSync(compiledFromCurrentDirectory)) {
    return compiledFromCurrentDirectory;
  }

  return join(currentDirectory, "..", "..", "dist", "esm", module, "index.js");
}

/** Loads an ESM-only application module compiled beside the NestJS output. */
export async function importInternalEsm<T>(module: InternalEsmModule): Promise<T> {
  const entry = resolveInternalEsmEntry(module, __dirname);
  return (await nativeDynamicImport(pathToFileURL(entry).href)) as T;
}

export async function importEsm<T>(specifier: string): Promise<T> {
  return (await nativeDynamicImport(specifier)) as T;
}
