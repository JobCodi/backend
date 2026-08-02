/**
 * e2e tests: exercise the full happy path over HTTP. These need a reachable
 * PostgreSQL instance (DATABASE_URL) with migrations applied — see the
 * final report / README for `docker compose up -d postgres` +
 * `pnpm --filter @jobcodi/api migration:up` setup steps. They are intentionally
 * kept out of the plain `pnpm test` unit-test run.
 */
module.exports = {
  rootDir: ".",
  testEnvironment: "node",
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "tsconfig.json" }],
  },
  testRegex: ".*\\.e2e-spec\\.ts$",
  moduleFileExtensions: ["js", "json", "ts"],
};
