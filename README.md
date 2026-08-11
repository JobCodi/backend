# JobCodi Backend

**JobCodi** 단일 NestJS 백엔드 레포. 취준생이 목표를 입력하면 AI가 대화로 검색 조건을 정교화하고, 서버가 여러 채용 소스에서 공고를 수집해 모아준다.

> 2026-07-31 전면 개편. 이전 방향(이력서 분석 + 직무 진단 리포트)은 폐기되었다. 배경은 [PRD §8](docs/product/prd.md#8-개편-배경).

## 역할

- 목표 입력 검증과 익명 세션 관리
- 5턴 LLM 대화 오케스트레이션 (TypeChain)
- 채용 공고 검색 툴 서버 (TypeMCP)
- 다중 소스 수집·정규화·중복 제거·스코어링
- 공고 피드 API

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD](docs/product/prd.md) | 제품 정의, 사용자 여정, MVP 범위, 성공 지표 |
| [대화 설계](docs/product/conversation-design.md) | 5턴 슬롯, 프롬프트 원칙, 환각 방지 |
| [아키텍처 개요](docs/architecture/overview.md) | 단일 레포 구조, 런타임 경계, 요청 흐름 |
| [수집 파이프라인](docs/architecture/ingestion.md) | SourceAdapter, 크롤러 가드, 정규화, 스코어링 |
| [데이터 모델](docs/architecture/data-model.md) | ERD, 엔티티, 값 객체, taxonomy |
| [REST API](docs/api/rest-api.md) | 엔드포인트 명세 |

## 스택

- Node.js 20+, TypeScript strict
- NestJS 11 (REST), MikroORM, PostgreSQL
- [`@theorvane/type-chain`](https://www.npmjs.com/package/@theorvane/type-chain) — LangChain 툴/에이전트 선언
- [`@theorvane/type-mcp`](https://www.npmjs.com/package/@theorvane/type-mcp) — MCP 서버 선언
- LangChain JS, Anthropic / OpenAI (env로 전환)
- Vitest (패키지), Jest (NestJS 앱)

## 단일 레포 구조

```text
backend/
├── src/
│   ├── contracts/      zod contracts
│   ├── job-mcp/        TypeMCP legacy CJS 모듈
│   ├── agent/          TypeChain legacy CJS 모듈
│   └── modules/        NestJS HTTP API
└── docs/
```

### 단일 CJS 앱

NestJS와 TypeMCP/TypeChain 모두 legacy decorator entrypoint를 사용한다. `tsconfig.json` 하나가 `experimentalDecorators: true`와 CommonJS runtime을 적용하며, 별도 ESM 컴파일·dynamic import·package manifest·workspace는 없다. 상세는 [아키텍처 개요](docs/architecture/overview.md)를 참고한다.

의존 방향은 단방향이다: `contracts → job-mcp → agent → api`.

## 시작하기

```bash
pnpm install --frozen-lockfile
```

PostgreSQL을 띄우고 `.env`를 만든다. `docker-compose.yml`의 개발 DB를 쓸 때는 `.env`의 `DATABASE_URL`에서 `***`를 compose의 `POSTGRES_PASSWORD`와 같은 값으로 바꾼 뒤 migration을 실행한다.

```bash
cp .env.example .env
```

빌드는 의존 순서대로 실행된다.

```bash
pnpm build
```

## 마이그레이션과 개발 서버

```bash
pnpm migration:up
pnpm dev
```

## 로컬 e2e

실행 중인 local Compose PostgreSQL을 사용할 때는 `DATABASE_URL`을 파일에 저장하거나 불러오지 말고, 각 명령의 프로세스 환경에만 명시한다. 아래의 `<local-compose-database-url>`은 로컬 Compose DB 연결 문자열로 바꾼다.

```bash
DATABASE_URL='<local-compose-database-url>' pnpm migration:up
DATABASE_URL='<local-compose-database-url>' pnpm test:e2e -- --runInBand
```

## 명령어

| 명령 | 설명 |
| --- | --- |
| `pnpm build` | 단일 NestJS 앱 빌드 |
| `pnpm typecheck` | 단일 tsconfig 타입 검사 |
| `pnpm lint` | 앱 소스 lint |
| `pnpm test` | Vitest·Jest 테스트 |
| `pnpm dev` | API 개발 서버 |

## 환경 변수

`.env.example` 참고. 주요 항목:

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `DATABASE_URL` | — | PostgreSQL 연결 문자열 |
| `AI_PROVIDER` | `anthropic` | `anthropic` \| `openai` |
| `AI_MODEL` | 프로바이더 기본값 | `initChatModel("<provider>:<model>")`로 조합 |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | — | 선택한 프로바이더의 키 |
| `INGEST_WORK24_API_KEY` | — | 고용24 공공데이터 API |
| `INGEST_SARAMIN_API_KEY` | — | 사람인 오픈 API |
| `INGEST_HTML_CRAWL_ENABLED` | `false` | 승인된 내장 플러그인 사이트 수집 마스터 스위치 |
| `INGEST_HTML_CRAWL_ALLOWLIST` | 빈 문자열 | 등록 사이트 entry URL에 허용할 hostname CSV |
| `ADMIN_TOKEN` | — | 사이트 등록·검토·승인·수동 실행 관리자 토큰 |
| `MCP_HTTP_ENABLED` | `false` | 외부 MCP Streamable HTTP 엔드포인트 |

## 수집 정책 (중요)

**공식 API가 기본이고, HTML 수집은 관리자가 명시적으로 승인한 사이트별 옵션이다.**

- 공식 API 어댑터(고용24, 사람인, Greenhouse/Lever)는 기존 키·설정이 있을 때만 활성화된다.
- 사이트는 내장 플러그인(`generic-static-list` 등), 이용약관 URL, 하나 이상의 HTTPS 목록 URL을 `draft → pending_review → active` 흐름으로 등록한다. `active` 사이트만 수집한다.
- 수집은 `INGEST_HTML_CRAWL_ENABLED=true`이고 등록 사이트의 모든 활성 entry URL hostname이 `INGEST_HTML_CRAWL_ALLOWLIST`에 있을 때만 가능하다. hostname은 공백과 대소문자를 정규화해 비교한다.
- 각 등록 URL은 공개 hostname·robots.txt·도메인별 rate limit을 통과해야 하며, 로그인 페이지·봇 탐지 우회·UA 위장·헤드리스 브라우저 렌더링은 하지 않는다.
- **공고 본문 전문은 저장하지 않는다.** 메타데이터·추출 키워드·원문 링크만 저장·노출한다.

관리 API는 `X-Admin-Token`으로 보호한다. 운영자는 사이트 이용약관을 검토하고 승인할 책임이 있다. 전체 규칙은 [수집 파이프라인](docs/architecture/ingestion.md)을 참고한다.

## API 설계 규칙

- DTO가 모든 외부 입력을 검증한다.
- **모든 공고 응답은 점수만이 아니라 매칭 근거(`reasons`)를 포함한다.**
- 프롬프트, 프로바이더 키, 사용자 답변 원문을 로그나 오류 응답에 담지 않는다.
- 공고 본문을 API로 반환하지 않는다.

## 워크플로

1. GitHub Issue에서 시작
2. `main`에서 브랜치 생성 (`feat/<issue-number>-short-name`)
3. 테스트와 함께 구현
4. 조직 템플릿으로 PR 생성, `Closes #<number>` 링크
5. 검증 명령 출력을 PR에 포함
