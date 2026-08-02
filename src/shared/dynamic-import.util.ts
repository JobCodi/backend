import { pathToFileURL } from "node:url";
import { join } from "node:path";

const nativeDynamicImport = new Function(
  "specifier",
  "return import(specifier);",
) as (specifier: string) => Promise<unknown>;

type InternalEsmModule = "contracts" | "job-mcp" | "agent";

/** Loads a separately compiled internal ESM module from the single NestJS repo. */
export async function importInternalEsm<T>(module: InternalEsmModule): Promise<T> {
  const entry = join(__dirname, "..", "internal", module, "src", "index.js");
  return (await nativeDynamicImport(pathToFileURL(entry).href)) as T;
}

export async function importEsm<T>(specifier: string): Promise<T> {
  return (await nativeDynamicImport(specifier)) as T;
}
