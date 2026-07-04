# AGENTS.md

This repository is the NestJS backend for JobCodi.

## Mandatory Rules

- You must read and follow [`Rules.md`](./Rules.md) before making changes.
- If an instruction here conflicts with `Rules.md`, follow `Rules.md` unless the user explicitly says otherwise.
- Keep TypeScript strict and avoid `any`, `@ts-ignore`, and unsafe non-null assertions.

## Issue-based Workflow

- Work must be based on a GitHub Issue.
- Before coding, identify the issue number and scope.
- Branch names must include the issue number, for example `feat/12-resume-analysis-api`.
- Pull requests must link the issue with `Closes #<number>` or `Refs #<number>`.
- Do not mix unrelated issues in one PR.

## Commit Messages

- Commit messages must be written in Korean.
- Keep the conventional type prefix when useful, but write the subject itself in Korean, for example `docs: 온보딩 API 문서 추가`.
- PR titles and bodies may include English technical terms when clearer, but commit subjects should remain Korean by default.

## Verification

Before claiming work is complete, run the relevant checks once scripts exist:

```bash
npm run lint
npm run test
npm run build
```

If a check cannot be run, explain the blocker in the PR.
