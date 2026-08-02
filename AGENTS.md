# AGENTS.md

이 레포는 JobCodi 단일 NestJS 백엔드 레포다 (NestJS + TypeChain + TypeMCP).

## 필수 규칙

- 변경 전에 [`Rules.md`](./Rules.md)를 읽고 따른다.
- 역할별 확인 항목은 [`.agents/README.md`](./.agents/README.md)에서 선택한다. 이 문서와 `Rules.md`를 대체하지 않는다.
- **모든 작업 소통은 한국어로 한다.** 사용자 보고, 계획, 이슈, PR, 커밋, 문서, 코드 리뷰는 한국어로 작성한다. 코드 식별자, 명령어, API·라이브러리의 고유 명칭만 필요한 범위에서 영문을 쓴다.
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

`root NestJS app`는 레거시 데코레이터, `internal/job-mcp`와 `internal/agent`는 표준 Stage 3 데코레이터다. 한 tsconfig에서 공존할 수 없다.

- NestJS 데코레이터(`@Injectable`, `@Module`, `@Controller`)를 `internal/*`에 쓰지 않는다.
- `@McpTool`, `@Tool`, `@Agent`를 `root NestJS app`에 쓰지 않는다.
- 새 tsconfig를 만들 때 `experimentalDecorators`를 어느 쪽에 맞출지 먼저 확인한다.

### 2. ESM 패키지를 CJS 앱에서 정적 임포트하는 것

`@jobcodi/agent`와 `@jobcodi/job-mcp`는 ESM 전용이고 `root NestJS app`는 CJS다.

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

## 작업 순서 (Issue → Branch → PR)

이슈 없이 구현을 시작하지 않는다. `/fix-issue <이슈번호>`([`.claude/commands/fix-issue.md`](./.claude/commands/fix-issue.md))가 아래 절차를 그대로 자동화한다.

1. **이슈 확인·생성**: `gh issue view <n>`으로 배경·범위·완료 기준을 읽는다. 없으면 조직 이슈 템플릿(`feature`/`bug`)으로 새로 만든다. 요구가 모호하면 구현 전에 질문한다.
2. **Notion 동기화** (선택, 팀 작업 시): JobCodi Notion `개발 작업 DB`에 카드가 없으면 만들고, 있으면 상태를 `Ready`→`In Progress`로 옮긴다. 이슈/PR 링크가 생기면 카드에 적어 넣는다.
3. **브랜치 생성**: `main`을 최신화한 뒤 이슈 번호가 들어간 브랜치를 만든다.
   ```bash
   git switch main && git pull
   git switch -c feat/<issue-number>-short-name   # feat|fix|docs|refac
   ```
4. **구현**: 이 문서와 [`Rules.md`](./Rules.md)를 따른다. 관련 없는 변경을 섞지 않는다.
5. **검증** (실제 실행하고 결과를 기록): 아래 [검증](#검증) 섹션의 명령을 전부 통과시킨다.
6. **커밋**: 한글 커밋 메시지, `type: 한글 요약` 형식 ([컨벤션](#컨벤션) 참고). 관련 없는 변경을 한 커밋에 섞지 않는다.
7. **PR**: 조직 PR 템플릿(`.github/PULL_REQUEST_TEMPLATE.md`)을 채워 연다. 검증 결과와 `Closes #<number>`를 반드시 포함한다.
   ```bash
   gh pr create --fill --base main
   ```
8. Notion 카드를 `Review`→(머지 후) `Done`으로 옮기고 검증 결과를 남긴다.

## 컨벤션

- **커밋·PR·이슈·문서는 한글로 쓴다.** 코드 식별자(변수·함수·타입명)와 기술 용어는 영문을 쓴다. 커밋 subject는 `type: 한글 요약` (예: `feat: 세션 상태 머신 구현`), PR 본문은 한글이되 기술 용어는 영문을 섞어도 된다.
- **코드 주석은 WHY만 남긴다.** 무엇을 하는지는 코드 자체로 드러나야 한다 — 숨은 제약, 특정 버그의 우회, 비직관적 동작일 때만 한 줄 주석을 단다.
- 브랜치: `feat|fix|docs|refac/<issue-number>-<kebab-case-slug>`.
- PR 하나는 이슈 하나, 사용자 눈에 보이는 API 또는 패키지 영역 하나로 유지한다.
- 프론트엔드(`JobCodi/frontend`)와 동일한 컨벤션을 쓴다 — 두 레포의 `AGENTS.md`는 이 절이 동일해야 한다.

## 검증

완료를 주장하기 전에 실행한다:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

실행할 수 없는 검사가 있으면 PR에 이유를 적는다. 통과한 척하지 않는다.

## 에이전트 하네스 (`.claude/`)

- [`CLAUDE.md`](./CLAUDE.md) — Claude Code가 세션 시작 시 `@AGENTS.md` · `@Rules.md`를 자동으로 불러오는 얇은 진입점.
- [`.claude/agents/code-reviewer.md`](./.claude/agents/code-reviewer.md) — 코드를 수정하지 않고 이 문서와 `Rules.md` 기준으로 리뷰만 하는 전용 서브에이전트.
- [`.claude/commands/fix-issue.md`](./.claude/commands/fix-issue.md) — `/fix-issue <이슈번호>`. 위 "작업 순서"를 그대로 실행한다.
- `.claude/settings.json` / `.claude/hooks/block-secrets.sh` — 파괴적 삭제(`rm -rf /`)와 `.env`·키 파일 노출·유출을 훅으로 차단한다.

## 역할 프로필 (`.agents/`)

- [`.agents/api-and-domain.md`](./.agents/api-and-domain.md) — API, 도메인, DB, 세션 상태 변경
- [`.agents/ingestion-and-mcp.md`](./.agents/ingestion-and-mcp.md) — 수집, 크롤링, MCP, LLM 경계 변경
- [`.agents/review.md`](./.agents/review.md) — 변경 전후의 백엔드 회귀·보안 리뷰
