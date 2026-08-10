import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";

const packageJsonUrl = new URL("../package.json", import.meta.url);
const repositoryUrl = new URL("../", import.meta.url);
const developmentPreloads = [
  "-r",
  "./scripts/resolve-source-js.cjs",
  "-r",
  "ts-node/register",
];
const developmentCommand = `node --watch ${developmentPreloads.join(" ")} src/main.ts`;

test("개발 런타임에서 설정된 preload로 애플리케이션 소스 모듈을 해석한다", async () => {
  const packageJson = JSON.parse(await readFile(packageJsonUrl, "utf8"));

  assert.equal(packageJson.scripts["start:dev"], developmentCommand);
  assert.equal(packageJson.scripts.dev, packageJson.scripts["start:dev"]);

  const result = spawnSync(
    process.execPath,
    [
      ...developmentPreloads,
      "-e",
      "const source = require('./src/shared/application-modules.module.ts'); if (!source.ApplicationModulesModule) process.exit(1);",
    ],
    {
      cwd: repositoryUrl,
      encoding: "utf8",
    },
  );

  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
});

test("개발 bootstrap은 소스 모듈 해석을 마친 뒤에만 실패한다", () => {
  const result = spawnSync(process.execPath, [...developmentPreloads, "src/main.ts"], {
    cwd: repositoryUrl,
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_URL: "postgresql://jobcodi:jobcodi@127.0.0.1:1/jobcodi",
      NODE_ENV: "development",
      PORT: "43172",
    },
    timeout: 8_000,
  });
  const output = `${result.stdout}\n${result.stderr}`;

  assert.doesNotMatch(output, /Cannot find module .*\.js/);
  assert.doesNotMatch(output, /UndefinedDependencyException/);
  assert.ok(
    result.error?.code === "ETIMEDOUT" || /ECONNREFUSED|connect|database|configuration/i.test(output),
    result.error?.message || output,
  );
});
