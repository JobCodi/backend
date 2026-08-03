# 아키텍처 개요

## 1. 왜 내부 ESM 모듈로 분리하는가

NestJS는 **레거시 데코레이터**(`experimentalDecorators: true` + `emitDecoratorMetadata`)를 요구한다. TypeChain/TypeMCP는 **표준 Stage 3 데코레이터**(`experimentalDecorators: false`)를 요구한다. `experimentalDecorators`는 tsconfig 단위 플래그라 한 컴파일 유닛에서 공존할 수 없다.

따라서 backend는 workspace·별도 package manifest가 없는 단일 NestJS 앱이며, `src/esm`만 하나의 `tsconfig.esm.json`으로 컴파일한다. NestJS 영역은 **빌드된 ESM JS**를 동적으로 임포트한다. 데코레이터는 모듈 평가 시점에 이미 적용된 상태라 런타임 충돌이 없다.

이 구조는 실측으로 검증했다:

```text
표준 데코레이터 ESM 패키지  →  legacy 데코레이터 CJS NestJS 앱에서 동적 import()
  getMcpServerDefinition()  →  { name: 'jobcodi_jobs', tools: ['count_jobs'] }  ✓
  getToolDefinitions()      →  ['commit_criteria']                              ✓
  메서드 직접 호출           →  정상 동작                                         ✓
```

## 2. 단일 레포 구성

```text
backend/
├── src/
│   ├── esm/                표준 데코레이터 ESM 앱 영역
│   │   ├── contracts/      zod 스키마·타입 정본
│   │   ├── job-mcp/        TypeMCP 서버
│   │   └── agent/          TypeChain 에이전트
│   └── modules/            NestJS API · legacy decorators · CJS
├── tsconfig.esm.json       ESM 영역 단일 컴파일 설정
├── package.json            단일 앱 의존성·명령
└── pnpm-lock.yaml
```

| 내부 모듈 | 책임 | 의존 |
| --- | --- | --- |
| `src/esm/contracts` | zod 스키마와 타입 정본. taxonomy, `GoalInput`, `SearchCriteria`, `JobPosting` DTO | zod |
| `src/esm/job-mcp` | `@McpServer`/`@McpTool` 선언, `JobQueryPort` 포트, stdio·HTTP 호스트 | contracts, @theorvane/type-mcp |
| `src/esm/agent` | `@Agent`/`@Tool` 대화 에이전트, 모델 프로바이더 스위칭 | contracts, job-mcp, @theorvane/type-chain, langchain |
| `src/modules` | HTTP API, MikroORM 영속화, 수집 어댑터, 스코어링, 오케스트레이션 | src/esm 전부 |

**의존 방향은 단방향이다.** `contracts → job-mcp → agent → src`. 역방향 임포트는 금지한다.

## 3. 런타임 경계

```text
┌─────────────────────────────────────────────────────────────────┐
│ root NestJS app  (NestJS, CJS)                                         │
│                                                                 │
│  Controllers ── Services ── MikroORM ── PostgreSQL              │
│                    │                                            │
│                    ├── IngestionService ── SourceAdapter[]      │
│                    │                        ├ work24 (공식 API) │
│                    │                        ├ saramin (공식 API)│
│                    │                        ├ greenhouse/lever  │
│                    │                        └ html-crawl (opt-in)│
│                    │                                            │
│                    ├── JobQueryAdapter ─────┐  implements       │
│                    │                        │  JobQueryPort     │
│                    └── DiscoveryService     │                   │
│                            │                │                   │
│              await import()│                │                   │
└────────────────────────────┼────────────────┼───────────────────┘
                             ↓                ↓
┌────────────────────────────────────────────────────────────────┐
│ src/esm/agent (ESM, 표준 데코레이터)                             │
│   @Agent DiscoveryAgent                                        │
│     @Tool record_answer                                        │
│     @Tool commit_criteria                                      │
│         │                                                      │
│         │ createTypeMcpLangChainTools()                        │
│         ↓                                                      │
│ src/esm/job-mcp (ESM, 표준 데코레이터)                           │
│   @McpServer JobMcpServer                                      │
│     @McpTool count_jobs / list_taxonomy / search_jobs / get_job│
│         └── JobQueryPort (resolver로 주입)                      │
└────────────────────────────────────────────────────────────────┘
                             ↑
                    ┌────────┴─────────┐
                    │ 외부 MCP 클라이언트 │  GET/POST /mcp (Streamable HTTP, opt-in)
                    └──────────────────┘
```

### 3.1 TypeMCP 서버가 두 곳에서 쓰이는 이유

`JobMcpServer`는 하나의 선언으로 두 소비자를 만족시킨다.

1. **In-process** — `@theorvane/type-chain/typemcp`의 `createTypeMcpLangChainTools()`가 이 서버를 LangChain 툴로 변환한다. MCP 전송 계층을 열지 않고 같은 Node 프로세스 안에서 직접 호출한다. 대화 에이전트가 이 경로를 쓴다.
2. **Out-of-process** — `@theorvane/type-mcp/http`의 `createMcpHandler()`로 Streamable HTTP 엔드포인트를 연다. Claude Desktop 같은 외부 MCP 클라이언트가 JobCodi의 공고 검색을 툴로 쓸 수 있다. 기본 비활성(`MCP_HTTP_ENABLED=false`).

### 3.2 JobQueryPort — 의존 역전 지점

`src/esm/job-mcp`는 DB를 모른다. `JobQueryPort` 인터페이스만 정의하고, 구현은 NestJS 영역이 MikroORM으로 제공한다. TypeMCP의 `InstanceResolver`가 이 주입 지점이다.

```ts
// src/esm/job-mcp — 포트만 정의
export interface JobQueryPort {
  count(query: CriteriaQuery): Promise<number>;
  search(query: CriteriaQuery, page: PageRequest): Promise<JobSearchResult>;
  get(id: string): Promise<JobPostingDto | null>;
  taxonomy(kind: TaxonomyKind): Promise<TaxonomyEntry[]>;
}

// root NestJS app — 구현 주입
const tools = await createTypeMcpLangChainTools(JobMcpServer, {
  resolver: { resolve: () => new JobMcpServer(this.jobQueryAdapter) },
});
```

**제약:** TypeMCP의 `McpServerConstructor` 타입이 `new (...args: readonly unknown[]) => object`라서, 생성자 파라미터를 `JobQueryPort`로 직접 타이핑하면 데코레이터 적용이 타입 에러가 난다. 생성자는 `unknown`으로 받고 타입 가드로 좁혀야 한다.

```ts
@McpServer({ name: "jobcodi_jobs", version: "0.1.0" })
export class JobMcpServer {
  readonly #port: JobQueryPort;

  constructor(port: unknown) {
    if (!isJobQueryPort(port)) {
      throw new TypeError("JobMcpServer requires a JobQueryPort.");
    }
    this.#port = port;
  }
}
```

### 3.3 내부 ESM 모듈을 CJS NestJS에서 소비하는 규칙

`src/esm/agent`와 `src/esm/job-mcp`는 ESM 전용이다(`@theorvane/type-chain`이 ESM 전용이라 그렇다). NestJS 영역은 CJS다.

| 대상 | 방법 |
| --- | --- |
| 타입 | root `tsconfig.json` alias를 통한 `import type { ... } from "@jobcodi/agent"` — 컴파일 시 소거되므로 안전 |
| 런타임 값 | `importInternalEsm("agent")` — async provider 팩토리 안에서 |

NestJS async provider가 이 경계에 정확히 맞는다.

```ts
{
  provide: DISCOVERY_AGENT_FACTORY,
  inject: [JobQueryAdapter, ConfigService],
  useFactory: async (port: JobQueryAdapter, config: ConfigService) => {
    const { createDiscoveryAgent } = await importInternalEsm("agent");
    return createDiscoveryAgent({ port, model: config.get("ai") });
  },
}
```

## 4. 요청 흐름

### 4.1 세션 생성

```text
POST /api/v1/sessions { goalInput }
  → GoalInput zod 검증
  → discovery_session INSERT (status: interviewing)
  → 에이전트 첫 질문 생성 (count_jobs 1회 호출)
  → 201 { sessionId, turn: { index: 1, question, choices } }
```

### 4.2 대화 턴

```text
POST /api/v1/sessions/:id/turns { turnIndex, answer }
  → 세션 상태 검증 (interviewing인지, turnIndex < 5인지)
  → discovery_turn INSERT (answer)
  → 에이전트 호출
      ├ count_jobs        (현재 누적 조건)
      ├ record_answer     (조건 patch 기록)
      └ [조건 충족 시] commit_criteria
  → criteriaPatch 누적 저장
  → commit되었거나 turnIndex == 5 → status: criteria_ready
  → 200 { turn: {...} } 또는 { criteria: {...} }
```

### 4.3 조건 확정과 수집

```text
POST /api/v1/sessions/:id/criteria/confirm
  → search_criteria 새 버전 INSERT (confirmedAt)
  → status: collecting
  → IngestionService.collectFor(criteria)
      ├ criteria → 소스별 NormalizedQuery 변환
      ├ 활성 SourceAdapter 병렬 실행 (소스별 타임아웃 15초)
      ├ RawPosting[] → 정규화 → job_posting UPSERT
      └ 중복 제거 (회사명 + 제목 정규화 해시)
  → ScoringService.rank(criteria, postings)
  → job_feed + job_feed_item INSERT
  → status: ready
  → 202 { feedId }   (수집은 비동기, 프론트는 폴링)
```

수집은 요청 스레드를 막지 않는다. `202 Accepted` 후 `GET /api/v1/sessions/:id/feed`가 `status: collecting`이면 프론트가 폴링한다.

## 5. 설정

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `NODE_ENV` | `development` | |
| `PORT` | `4000` | |
| `DATABASE_URL` | — | PostgreSQL 연결 문자열 |
| `AI_PROVIDER` | `anthropic` | `anthropic` \| `openai` |
| `AI_MODEL` | 프로바이더별 기본값 | `initChatModel("<provider>:<model>")`로 조합 |
| `ANTHROPIC_API_KEY` | — | `AI_PROVIDER=anthropic`일 때 필수 |
| `OPENAI_API_KEY` | — | `AI_PROVIDER=openai`일 때 필수 |
| `AI_TIMEOUT_MS` | `30000` | 턴당 LLM 타임아웃 |
| `INGEST_WORK24_API_KEY` | — | 고용24 공공데이터 API 키 |
| `INGEST_SARAMIN_API_KEY` | — | 사람인 오픈 API 키 |
| `INGEST_HTML_CRAWL_ENABLED` | `false` | HTML 크롤러 마스터 스위치 |
| `INGEST_HTML_CRAWL_ALLOWLIST` | `` | 크롤 허용 도메인 CSV |
| `INGEST_USER_AGENT` | `JobCodiBot/0.1 (+https://jobcodi.example/bot)` | 크롤러 User-Agent |
| `INGEST_MIN_INTERVAL_MS` | `2000` | 도메인당 최소 요청 간격 |
| `MCP_HTTP_ENABLED` | `false` | 외부 MCP Streamable HTTP 엔드포인트 |

## 6. 관측성

| 대상 | 로깅 |
| --- | --- |
| LLM 호출 | 프로바이더, 모델, 지연, 토큰 수, 툴 콜 이름. **프롬프트 본문과 사용자 답변 원문은 로깅하지 않는다** |
| 수집 실행 | `ingestion_run` 테이블에 소스별 fetched/upserted/실패 기록 |
| 크롤러 요청 | 도메인, 상태코드, robots 판정. 응답 본문은 로깅하지 않는다 |
| 스코어링 | 상위 N건의 점수 구성 요소 (디버그 레벨만) |

## 관련 문서

- [PRD](../product/prd.md)
- [대화 설계](../product/conversation-design.md)
- [수집 파이프라인과 컴플라이언스](ingestion.md)
- [데이터 모델](data-model.md)
- [REST API 명세](../api/rest-api.md)
