# AGENTS.md

이 레포는 JobCodi 백엔드 모노레포다 (NestJS + TypeChain + TypeMCP).

## 필수 규칙

- 변경 전에 [`Rules.md`](./Rules.md)를 읽고 따른다.
- 여기와 `Rules.md`가 충돌하면 `Rules.md`를 따른다. 사용자가 명시적으로 달리 말한 경우는 예외.
- TypeScript strict를 유지한다. `any`, `@ts-ignore`, non-null 단언(`!`)을 쓰지 않는다.

## Notion Kanban Workflow

- 작업 시작 전 JobCodi Notion `개발 작업 DB` 카드를 생성하거나 갱신한다.
- 카드에는 제목, 범위, 상태, 우선순위, Sprint, Repository, Issue/PR 링크, 담당, 완료 기준을 기록한다.
- 카드 상태는 `Backlog`/`Ready` → `In Progress` → PR 오픈 시 `Review` → 병합·검증 후 `Done` 순서로 갱신한다.
- 주요 전환, blocker, PR 링크, 검증 결과를 카드에 간단히 남긴다.
- Notion 토큰·자격 증명은 Issue, PR, 커밋, 로그, 문서에 절대 기록하지 않는다.

## Commit Messages

- 커밋 메시지는 한국어로 작성한다.
- 필요하면 conventional type prefix를 유지하되 제목은 한국어로 작성한다. 예: `docs: 온보딩 API 문서 추가`.

## 이 레포에서 가장 자주 틀리는 것

### 1. 데코레이터 모드를 섞는 것

`apps/api`는 레거시 데코레이터, `packages/job-mcp`와 `packages/agent`는 표준 Stage 3 데코레이터다. 한 tsconfig에서 공존할 수 없다.

- NestJS 데코레이터(`@Injectable`, `@Module`, `@Controller`)를 `packages/*`에 쓰지 않는다.
- `@McpTool`, `@Tool`, `@Agent`를 `apps/api`에 쓰지 않는다.
- 새 tsconfig를 만들 때 `experimentalDecorators`를 어느 쪽에 맞출지 먼저 확인한다.

### 2. ESM 패키지를 CJS 앱에서 정적 임포트하는 것

`@jobcodi/agent`와 `@jobcodi/job-mcp`는 ESM 전용이고 `apps/api`는 CJS다.

```ts
import type { X } from "@jobcodi/agent";              // ✅ 타입은 정적으로
const { createX } = await import("@jobcodi/agent");   // ✅ 값은 동적으로
import { createX } from "@jobcodi/agent";             // ❌ 런타임에 터진다
```

### 3. `@McpServer` 생성자에 구체 타입을 쓰는 것

생성자 파라미터는 `unknown`으로 받고 타입 가드로 좁힌다. `Rules.md §1.3` 참고.

### 4. 크롤링 기본값을 켜는 것

`INGEST_HTML_CRAWL_ENABLED`의 기본값은 `false`이고, `INGEST_HTML_CRAWL_ALLOWLIST`의 기본값은 비어 있다. **테스트를 통과시키려고 이 기본값을 바꾸지 않는다.** 어떤 도메인도 코드에 하드코딩하지 않는다.

### 5. 공고 응답에서 `reasons`를 빼는 것

모든 공고 응답은 매칭 근거를 포함해야 한다. 점수만 반환하면 계약 위반이다.

## 라이브러리

LangChain이나 MCP를 구현할 때는 다음 두 라이브러리를 쓴다. 다른 래퍼를 새로 만들지 않는다.

| 용도 | 패키지 | 진입점 |
| --- | --- | --- |
| MCP 서버 선언 | `@theorvane/type-mcp` | `.`, `./http`, `./langchain` |
| LangChain 툴·에이전트 | `@theorvane/type-chain` | `.`, `./langchain`, `./agent`, `./typemcp` |

두 라이브러리 모두 **런타임 정책을 제공하지 않는다.** 인가, 승인, 재시도, 타임아웃, 감사, 영속화, 마스킹은 전부 애플리케이션 책임이다. 라이브러리가 알아서 해줄 거라고 가정하지 않는다.

## Issue 기반 워크플로

- 작업은 GitHub Issue에서 시작한다.
- 코딩 전에 이슈 번호와 범위를 확인한다.
- 브랜치명에 이슈 번호를 넣는다: `feat/12-work24-adapter`.
- PR은 `Closes #<number>` 또는 `Refs #<number>`로 이슈를 링크한다.
- 관련 없는 이슈를 한 PR에 섞지 않는다.

## 검증

완료를 주장하기 전에 실행한다:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

실행할 수 없는 검사가 있으면 PR에 이유를 적는다. 통과한 척하지 않는다.
