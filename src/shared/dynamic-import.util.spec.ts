import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { resolveInternalEsmEntry } from "./dynamic-import.util";

describe("resolveInternalEsmEntry", () => {
  it("uses dist output when the NestJS app runs from src", () => {
    const repositoryRoot = join(tmpdir(), `jobcodi-${randomUUID()}`);
    const sourceSharedDirectory = join(repositoryRoot, "src", "shared");

    expect(resolveInternalEsmEntry("contracts", sourceSharedDirectory)).toBe(
      join(repositoryRoot, "dist", "internal", "contracts", "src", "index.js"),
    );
  });

  it("uses its adjacent artifact when the NestJS app runs from dist", () => {
    const repositoryRoot = join(tmpdir(), `jobcodi-${randomUUID()}`);
    const compiledEntry = join(repositoryRoot, "dist", "internal", "contracts", "src", "index.js");
    mkdirSync(join(repositoryRoot, "dist", "shared"), { recursive: true });
    mkdirSync(join(repositoryRoot, "dist", "internal", "contracts", "src"), { recursive: true });
    writeFileSync(compiledEntry, "export {};\n");

    expect(resolveInternalEsmEntry("contracts", join(repositoryRoot, "dist", "shared"))).toBe(compiledEntry);
  });
});
