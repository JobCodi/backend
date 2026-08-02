import { resolve } from "node:path";
import { resolveRootEnvFile } from "./env-file.util";

describe("resolveRootEnvFile", () => {
  it("resolves the repository .env from source and compiled config directories", () => {
    const repositoryRoot = "/tmp/jobcodi";

    expect(resolveRootEnvFile(`${repositoryRoot}/src/config`)).toBe(resolve(repositoryRoot, ".env"));
    expect(resolveRootEnvFile(`${repositoryRoot}/dist/config`)).toBe(resolve(repositoryRoot, ".env"));
  });
});
