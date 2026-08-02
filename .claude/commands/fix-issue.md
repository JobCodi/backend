---
description: GitHub Issue 번호를 받아 이슈 우선 워크플로우로 구현한다.
argument-hint: <issue-number>
allowed-tools: Bash(gh issue *), Bash(gh pr *), Bash(git *), Bash(npm *), Read, Edit, Write, Grep, Glob
---

# /fix-issue

이 레포의 이슈 우선 워크플로우로 이슈 하나를 끝까지 처리한다. 반드시 [`AGENTS.md`](../../AGENTS.md)와 정본 상세 규칙 [`Rules.md`](../../Rules.md)를 먼저 따른다.

## 대상 이슈

`#$1`

## 절차

1. **이슈 파악**: `gh issue view $1`로 배경/작업 범위/완료 기준을 읽는다. 요구가 모호하면 진행 전에 질문한다.
2. **브랜치 생성**: 기본 브랜치 `main` 최신화 후 이슈 번호 브랜치를 만든다.
   ```bash
   git switch main && git pull
   git switch -c feat/$1-<short-name>   # 브랜치 타입: feat|fix|docs|refac
   ```
3. **탐색**: 어느 패키지(`apps/api`, `packages/{contracts,job-mcp,agent}`)가 대상인지 먼저 판단하고, 그 패키지의 기존 패턴과 의존 방향(`contracts → job-mcp → agent → api`)을 확인한다.
4. **구현**:
   - 데코레이터 모드를 섞지 않는다 — `job-mcp`/`agent`는 Stage-3, `api`는 레거시.
   - `api`가 `job-mcp`/`agent`의 런타임 값을 쓸 때는 `await import()`, 타입은 `import type`.
   - 모든 공고 응답에 `reasons`를 포함한다. 점수만 반환하지 않는다.
   - 새 수집 소스는 `SourceAdapter`를 구현하고, `isEnabled()`는 네트워크 없이 설정만으로 판단한다. HTML 크롤은 opt-in(마스터 스위치+allowlist)만 허용하고 도메인을 하드코딩하지 않는다.
   - 외부 입력(HTTP 요청, LLM 출력, 크롤링 응답)은 `contracts`의 zod 스키마로 검증한 뒤에만 쓴다.
   - `any`, `@ts-ignore`, non-null 단언(`!`) 금지.
   - 프롬프트·키·사용자 답변 원문을 로그/오류 메시지에 남기지 않는다.
   - 사소하지 않은 서비스에는 단위 테스트를, 신규/변경 엔드포인트에는 e2e 테스트를 붙인다.
5. **검증** (실제 실행하고 결과를 기록):
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```
6. **커밋**: `type: 한글 요약` 형식. 관련 없는 변경을 섞지 않는다.
7. **PR**: 조직 PR 템플릿을 채워 연다. 변경 요약·실제 검증 결과·`Closes #$1`을 포함한다.
   ```bash
   gh pr create --fill --base main
   ```
8. **보고**: 무엇을 바꿨고, 검증 결과가 무엇이며, 남은 확인 사항이 있으면 명시한다.

## 하지 말 것

- 이슈/브랜치 없이 바로 구현하지 않는다.
- 검증을 실행하지 않고 "완료"라고 하지 않는다.
- `INGEST_HTML_CRAWL_ENABLED`/`INGEST_HTML_CRAWL_ALLOWLIST` 기본값을 테스트 통과를 위해 바꾸지 않는다.
- 요청 범위를 넘는 대규모 리팩터링을 임의로 하지 않는다.
