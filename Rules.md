# JobCodi Backend Rules

이 문서는 JobCodi 단일 NestJS 백엔드 레포의 구조와 TypeScript 규약을 정의한다.

## 1. 단일 레포 구조

단일 NestJS 앱 안에서 `src/esm` 영역만 데코레이터 모드로 분리한다. 별도 package manifest·workspace·독립 앱은 두지 않는다.

```text
backend/
├── package.json                  # 단일 앱 root
├── tsconfig.json                 # NestJS(CJS) 컴파일러 옵션
├── tsconfig.esm.json             # src/esm ESM 공통 옵션
└── src/
    ├── esm/
    │   ├── contracts/            # zod contracts
    │   ├── job-mcp/              # TypeMCP ESM 모듈
    │   └── agent/                # TypeChain ESM 모듈
    └── modules/                  # NestJS HTTP API
```

| 앱 모듈 | 데코레이터 | 모듈 | 책임 |
| --- | --- | --- | --- |
| `contracts` | 없음 | ESM | zod 스키마와 타입 정본 |
| `job-mcp` | 표준 (Stage 3) | ESM | TypeMCP 서버 선언, `JobQueryPort` |
| `agent` | 표준 (Stage 3) | ESM | TypeChain 에이전트, 모델 프로바이더 |
| `src` | 레거시 (`experimentalDecorators`) | CJS | NestJS HTTP, MikroORM, 수집, 스코어링 |

### 1.1 의존 방향

```text
contracts → job-mcp → agent → src
```

**역방향 임포트는 금지한다.** `contracts`가 `src`를 알아서는 안 되고, `job-mcp`가 MikroORM을 알아서는 안 된다. DB 접근이 필요하면 포트 인터페이스를 선언하고 `src`가 구현을 주입한다.

### 1.2 데코레이터 경계 규칙

`experimentalDecorators`는 tsconfig 단위 플래그다. 한 컴파일 유닛에서 레거시와 표준 데코레이터를 섞을 수 없다.

- **표준 데코레이터 패키지**(`job-mcp`, `agent`)에 NestJS 데코레이터(`@Injectable`, `@Module` 등)를 쓰지 않는다.
- **NestJS 앱**(`src`)에 `@McpTool`, `@Tool`, `@Agent`를 쓰지 않는다.
- `src`에서 내부 ESM 모듈의 **런타임 값**을 쓸 때는 `importInternalEsm()`을 쓴다. 최상단 `import`는 타입 전용(`import type`)만 허용한다.

```ts
// ✅ src에서 타입은 정적으로
import type { DiscoveryAgentHandle } from "@jobcodi/agent";

// ✅ 런타임 값은 async provider 안에서 내부 ESM loader로
useFactory: async () => {
  const { createDiscoveryAgent } = await importInternalEsm("agent");
  return createDiscoveryAgent(/* ... */);
}

// ❌ CJS에서 ESM 전용 패키지를 정적 임포트
import { createDiscoveryAgent } from "@jobcodi/agent";
```

### 1.3 TypeMCP 생성자 규약

`@McpServer`가 붙는 클래스의 생성자 파라미터는 반드시 `unknown`으로 받고 타입 가드로 좁힌다. TypeMCP의 `McpServerConstructor` 타입이 `new (...args: readonly unknown[]) => object`라서, 구체 타입으로 선언하면 데코레이터 적용이 타입 에러를 낸다.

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

## 2. NestJS 앱 구조 (`root NestJS app`)

기능 우선 구조. 도메인 코드는 소유 모듈 가까이 둔다.

```text
src/
├── main.ts
├── app.module.ts
├── common/
│   ├── constants/  decorators/  dto/  exceptions/
│   ├── filters/  guards/  interceptors/  pipes/
│   ├── types/  utils/
├── config/
│   ├── env.schema.ts
│   └── configuration.ts
├── database/
│   ├── mikro-orm.config.ts
│   ├── migrations/
│   ├── entities/                 # 도메인을 넘나드는 공용 엔티티만
│   └── database.module.ts
├── modules/
│   ├── sessions/                 # 세션 생성·조회
│   ├── discovery/                # 5턴 대화 오케스트레이션
│   ├── criteria/                 # 조건 버전 관리·수정·확정
│   ├── jobs/                     # 공고 조회, JobQueryPort 구현
│   ├── feed/                     # 피드 생성·조회, 스코어링
│   ├── ingestion/                # 소스 어댑터, 수집 실행
│   │   ├── adapters/
│   │   ├── mappings/             # 소스별 taxonomy 매핑
│   │   └── crawl/                # robots.txt, 레이트리밋
│   └── mcp/                      # Streamable HTTP 마운트 (opt-in)
└── shared/
    ├── interfaces/  result.ts  validators/
```

### 기능 모듈 형태

```text
modules/<feature>/
├── <feature>.module.ts
├── <feature>.controller.ts
├── <feature>.service.ts
├── dto/
├── entities/
├── repositories/                 # 커스텀 리포지토리가 필요할 때만
├── types/
└── tests/
```

### 경계 규칙

- 컨트롤러는 전송 관심사만 처리한다: 라우팅, 상태 코드, 요청/응답 매핑.
- 서비스가 애플리케이션 로직과 오케스트레이션을 담당한다.
- 다른 기능 모듈의 내부 파일을 임포트하지 않는다. 모듈이 export하는 provider만 쓴다.
- 프롬프트, 프로바이더 키, 사용자 답변 원문을 로그에 남기지 않는다.

## 3. MikroORM 규칙

- 엔티티 속성과 관계에 명시적 타입을 붙인다.
- 기능이 소유하는 엔티티는 그 모듈 안에, 도메인을 넘나드는 것만 `src/database/entities`에.
- 스키마 변경은 항상 마이그레이션으로. 운영에서 schema sync를 쓰지 않는다.
- 엔티티 클래스를 API 응답에 그대로 쓰지 않는다. 응답 DTO로 매핑한다.
- 컨트롤러에서 lazy loading이 터지지 않도록, 필요한 관계는 서비스/리포지토리에서 의도적으로 로드한다.
- 다중 쓰기 유스케이스는 명시적 트랜잭션으로 감싼다.
- `jsonb` 컬럼은 `contracts`의 zod 스키마로 읽기/쓰기 양쪽에서 검증한다.

## 4. TypeScript 규약

### 엄격성

- `strict`를 끄지 않는다.
- `any`를 쓰지 않는다. `unknown`, 제네릭, DTO, 명시적 인터페이스를 쓴다.
- `@ts-ignore`를 쓰지 않는다. 타입을 고치거나 검증으로 경계를 격리한다.
- non-null 단언(`!`)을 피한다. 명시적 가드를 쓴다.
- 공개 객체 형태와 DTO 계약에는 `interface`를, 유니온·유틸리티·판별 유니온에는 `type`을 쓴다.

### 네이밍

| 대상 | 규칙 | 예시 |
| --- | --- | --- |
| 파일 | kebab-case | `job-feed.service.ts` |
| 클래스 | PascalCase | `JobFeedService` |
| 인터페이스 | PascalCase, `I` 접두 없음 | `SourceAdapter` |
| 타입/유니온 | PascalCase | `MatchReasonKind` |
| 전역 상수 | SCREAMING_SNAKE_CASE | `MAX_TURN_COUNT` |
| DTO | `CreateXDto` `UpdateXDto` `XResponseDto` | `CreateSessionDto` |

### 임포트

- 가능하면 타입 전용 임포트를 쓴다: `import type { SearchCriteria } from "@jobcodi/contracts";`
- 패키지 간 deep import를 하지 않는다. `exports`에 선언된 진입점만 쓴다.

### 오류 처리

- 컨트롤러 경계에서 NestJS HTTP 예외를 쓴다.
- 예측 가능한 실패는 타입드 도메인 에러나 `Result<T, E>`로 다룬다.
- 외부 프로바이더 호출은 컨트롤러로 넘기기 전에 오류를 정규화한다.
- **오류 메시지에 프롬프트·키·사용자 답변 원문을 담지 않는다.**

### 검증

- 모든 외부 입력을 검증한다.
- LLM 출력은 신뢰하지 않는다. `contracts`의 zod 스키마로 검증한 뒤에만 영속화한다.
- 크롤링·API 응답도 신뢰하지 않는다. 정규화 전에 스키마 검증한다.

## 5. 수집 규칙

- 새 소스는 `SourceAdapter` 인터페이스를 구현한다. 파이프라인은 소스 종류를 구분하지 않는다.
- `isEnabled()`는 네트워크를 타지 않는다. 환경설정만으로 판단한다.
- `kind: "html-crawl"` 어댑터는 `requiresOptIn: true`여야 하고, 마스터 스위치와 allowlist를 모두 통과해야 동작한다.
- **allowlist에 도메인을 하드코딩하지 않는다.** 코드가 기본값만으로 특정 사이트를 크롤하는 상태가 되어서는 안 된다.
- robots.txt 조회에 실패하면 스킵한다. 없는 것으로 간주하지 않는다.
- 로그인 페이지 접근, CAPTCHA 우회, User-Agent 위장, 헤드리스 브라우저 렌더링은 하지 않는다.
- **공고 본문 전문을 저장하지 않는다.** 추출한 키워드와 `contentHash`만 남긴다.

## 6. 응답 계약

- **모든 공고 응답은 `reasons`를 포함한다.** 점수만 반환하는 응답은 계약 위반이다.
- 지금 지원 가능한 공고와 준비가 필요한 공고를 구분해 표시할 수 있도록, `reasons`의 `kind`를 `match`/`caution`/`gap`으로 나눈다.
- 응답은 프론트가 그대로 렌더할 수 있는 형태여야 한다. 클라이언트가 점수를 재계산하게 만들지 않는다.

## 7. 테스트

- 사소하지 않은 모든 서비스에 단위 테스트를 붙인다.
- 제품 동작을 정의하는 API 엔드포인트에는 e2e 테스트를 붙인다.
- 테스트는 성공, 검증 실패, 상태 전이 실패를 각각 다룬다.
- 수집 어댑터는 고정된 픽스처 응답으로 정규화 결과를 검증한다. 테스트에서 실제 외부 호출을 하지 않는다.
- 크롤러 가드(robots.txt 판정, 레이트리밋, allowlist)는 단위 테스트 필수다.
- PR에는 실제 명령 출력을 포함한다: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## 8. Issue 기반 워크플로

- GitHub Issue 없이 구현을 시작하지 않는다.
- 브랜치명에 이슈 번호를 넣는다: `feat/<issue-number>-short-name`, `fix/<issue-number>-short-name`.
- PR은 `Closes #<number>` 또는 `Refs #<number>`로 이슈를 링크한다.
- PR 하나는 이슈 하나, 동작 변경 하나로 유지한다.
