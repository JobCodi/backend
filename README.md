# JobCodi Backend

**JobCodi** 백엔드 모노레포. 취준생이 목표를 입력하면 AI가 대화로 검색 조건을 정교화하고, 서버가 여러 채용 소스에서 공고를 수집해 모아준다.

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
| [아키텍처 개요](docs/architecture/overview.md) | 모노레포 구조, 런타임 경계, 요청 흐름 |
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

## 모노레포 구조

```text
backend/
├── apps/
│   └── api/          @jobcodi/api        NestJS · legacy decorators · CJS
├── packages/
│   ├── contracts/    @jobcodi/contracts  zod 스키마·타입 정본 · ESM
│   ├── job-mcp/      @jobcodi/job-mcp    TypeMCP 서버 · 표준 decorators · ESM
│   └── agent/        @jobcodi/agent      TypeChain 에이전트 · 표준 decorators · ESM
└── docs/
```

### 왜 나눠져 있는가

NestJS는 레거시 데코레이터(`experimentalDecorators: true`)를, TypeChain/TypeMCP는 표준 Stage 3 데코레이터를 요구한다. `experimentalDecorators`는 tsconfig 단위 플래그라 한 컴파일 유닛에서 공존할 수 없다. 패키지를 나누고 NestJS가 **빌드된 JS**를 `await import()`로 소비한다. 상세와 실측 검증 결과는 [아키텍처 개요 §1](docs/architecture/overview.md#1-왜-모노레포인가).

의존 방향은 단방향이다: `contracts → job-mcp → agent → api`.

## 시작하기

```bash
npm install
```

PostgreSQL을 띄우고 `.env`를 만든다.

```bash
cp .env.example .env
```

빌드는 의존 순서대로 실행된다.

```bash
npm run build
```

마이그레이션과 개발 서버:

```bash
npm run migration:up --workspace @jobcodi/api
```

```bash
npm run dev --workspace @jobcodi/api
```

## 명령어

| 명령 | 설명 |
| --- | --- |
| `npm run build` | 전 워크스페이스 빌드 (의존 순서) |
| `npm run typecheck` | 전 워크스페이스 타입 체크 |
| `npm run lint` | 전 워크스페이스 lint |
| `npm test` | 전 워크스페이스 테스트 |
| `npm run dev --workspace @jobcodi/api` | API 개발 서버 |
| `npm run mcp:stdio --workspace @jobcodi/job-mcp` | MCP 서버를 stdio로 단독 실행 |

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
| `INGEST_HTML_CRAWL_ENABLED` | `false` | HTML 크롤러 마스터 스위치 |
| `INGEST_HTML_CRAWL_ALLOWLIST` | (빈 값) | 크롤 허용 도메인 CSV |
| `MCP_HTTP_ENABLED` | `false` | 외부 MCP Streamable HTTP 엔드포인트 |

## 수집 정책 (중요)

**공식 API가 기본이고, HTML 크롤링은 운영자가 명시적으로 켜는 옵션이다.**

- 공식 API 어댑터(고용24, 사람인, Greenhouse/Lever)는 키만 있으면 자동 활성.
- HTML 크롤러는 `INGEST_HTML_CRAWL_ENABLED=true` **그리고** 도메인이 allowlist에 있어야 동작한다. 코드에는 어떤 도메인도 기본값으로 넣지 않는다.
- 크롤러는 robots.txt를 준수하고, 도메인당 레이트리밋을 걸고, 식별 가능한 User-Agent를 쓴다. 로그인 페이지 접근, 봇 탐지 우회, UA 위장은 하지 않는다.
- **공고 본문 전문은 저장하지 않는다.** 메타데이터·추출 키워드·원문 링크만 저장·노출한다.

어떤 도메인을 allowlist에 넣을지는 운영자가 해당 사이트 이용약관을 확인하고 판단할 몫이다. 전체 규칙은 [수집 파이프라인](docs/architecture/ingestion.md).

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
