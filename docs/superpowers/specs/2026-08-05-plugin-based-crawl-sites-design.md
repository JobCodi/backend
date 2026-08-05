# 내장 플러그인형 채용사이트 수집 설계

**상태:** 사용자 검토 대기
**작성일:** 2026-08-05
**범위:** JobCodi backend의 공고 수집 파이프라인

## 1. 목표

기본 수집 경로는 고용24 같은 정부 공식 API로 유지한다. 운영자는 채용사이트별로 여러 공고 목록 URL을 등록하고, 서버가 제공하는 **검증된 내장 플러그인**을 선택해 필요한 공고 메타데이터를 수집할 수 있어야 한다.

사용자 제공 JavaScript, 임의 셸 명령, 브라우저 자동화는 지원하지 않는다. 각 사이트는 등록·검토·활성화 이후에만 수집 대상이 된다.

## 2. 결정 사항

| 항목 | 결정 |
| --- | --- |
| 기본 활성 소스 | 정부 공식 API(`work24`)만 기본 활성. 기타 공식/ATS API는 기존 키·설정이 있을 때만 활성 |
| 등록 단위 | 채용사이트별 `CrawlSite`. 하나의 사이트는 여러 공고 목록 URL을 가질 수 있음 |
| 확장 방식 | 코드에 등록된 내장 플러그인만 선택. 사용자 코드 실행 금지 |
| 플러그인 MVP | `generic-static-list`부터 제공. 이후 `greenhouse-board`, `lever-board`를 같은 인터페이스로 추가 |
| 관리 권한 | MVP의 사이트 등록·활성화·수동 실행 API는 `X-Admin-Token`으로 보호 |
| 승인 흐름 | `draft → pending_review → active → suspended` 상태. `active`만 수집 |
| HTML 수집 정책 | 기존 robots.txt, 도메인별 rate limit, timeout, 정적 HTML 전용, 본문 미저장 정책을 그대로 적용 |

## 3. 문제와 경계

현재 `html-crawl` 어댑터는 전역 `INGEST_HTML_CRAWL_ENABLED`와 `INGEST_HTML_CRAWL_ALLOWLIST`에서 도메인을 읽고, 코드로 주입한 도메인별 extractor가 있을 때만 동작한다. 따라서 사이트를 추가하려면 배포와 환경변수 변경이 필요하다.

새 구조는 사이트 데이터와 플러그인 코드를 분리한다.

- **사이트 설정**은 DB에서 관리한다. 운영자는 재배포 없이 URL을 추가·중지할 수 있다.
- **플러그인 구현**은 코드에서 관리한다. 안전성·정규화 품질이 검토된 유형만 배포한다.
- 사이트가 어떤 플러그인을 사용하더라도 결과는 기존 `RawPosting` 계약으로 들어가며, 정규화·중복 제거·스코어링·피드 생성은 변경하지 않는다.

익명 세션만 있는 현 MVP에서 일반 이용자가 임의 URL을 즉시 실행하게 하면 SSRF와 약관 위반 위험이 생긴다. 그러므로 MVP의 “사용자 등록”은 운영 관리자 사용자를 뜻하며, 일반 서비스 이용자가 등록 요청을 제출하는 기능은 별도 인증·소유권 설계가 생긴 뒤 추가한다.

## 4. 아키텍처

```text
관리자 API
  │
  ▼
CrawlSiteService ── 검증 ──> CrawlSite / CrawlSiteEntryUrl (PostgreSQL)
  │                                  │
  │                                  ▼
  │                         active 사이트 설정 조회
  ▼                                  │
BuiltinCrawlPluginRegistry <── pluginId ── ConfiguredSiteAdapterFactory
  │                                  │
  ▼                                  ▼
BuiltinCrawlPlugin                 SourceAdapter[]
  │                                  │
  └─ extract() → RawPosting[] ──────┴─> 기존 IngestionService
                                             │
                                             ▼
                              normalize → dedupe → score → feed
```

### 4.1 핵심 인터페이스

`src/job-mcp/types.ts`의 기존 `SourceAdapter`는 수집 파이프라인의 공통 포트로 유지한다. 새 플러그인 경계는 `src/modules/ingestion/plugins`에 둔다.

```ts
export interface CrawlPluginContext {
  readonly siteId: string;
  readonly sourceId: string;
  readonly entryUrl: string;
  readonly fetchContext: FetchContext;
}

export interface BuiltinCrawlPlugin<Config> {
  readonly id: string;
  readonly displayName: string;
  readonly configSchema: z.ZodType<Config>;

  validateEntryUrl(url: URL, config: Config): string | null;
  extract(html: string, context: CrawlPluginContext, config: Config): readonly RawPosting[];
}

export interface BuiltinCrawlPluginRegistry {
  get(pluginId: string): BuiltinCrawlPlugin<unknown> | null;
  list(): readonly BuiltinCrawlPluginDescriptor[];
}
```

- `validateEntryUrl`은 허용하지 않는 scheme, hostname, 경로를 네트워크 호출 전에 거절한다.
- `extract`은 HTML 문자열과 승인된 entry URL만 받고 `RawPosting[]`만 반환한다.
- 플러그인은 DB·Nest request 객체·임의 환경변수에 직접 접근하지 않는다.
- 플러그인 설정은 등록·수정 시 Zod로 검증하고, 실행 시 재검증한다.

### 4.2 MVP 플러그인: `generic-static-list`

정적 HTML의 공고 목록에서 제한된 CSS selector 설정으로 다음 필드를 읽는다.

| 필드 | 설정 | 필수 |
| --- | --- | --- |
| 공고 카드 | `itemSelector` | 예 |
| 제목 | `titleSelector` | 예 |
| 상세 링크 | `linkSelector` | 예 |
| 회사명 | `companySelector` | 예 |
| 근무지 | `regionSelector` | 아니오 |
| 고용형태 | `employmentTypeSelector` | 아니오 |
| 경력 | `experienceSelector` | 아니오 |
| 마감일 | `closesAtSelector` | 아니오 |
| 등록일 | `postedAtSelector` | 아니오 |

설정은 selector 문자열, 상대 링크 처리 여부, 최대 항목 수 등 선언형 값만 허용한다. 템플릿 코드·정규식 실행·JavaScript·원격 설정 URL은 허용하지 않는다. 플러그인이 읽는 목록 URL은 사이트별로 사전 등록된 `https` URL뿐이다.

## 5. 데이터 모델

### 5.1 `crawl_site`

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | 사이트 식별자 |
| `source_id` | text unique | 공고의 `sourceId`, 예: `site_<uuid>` |
| `display_name` | text | 운영 화면·피드 요약 표시명 |
| `plugin_id` | text | 레지스트리에 있는 내장 플러그인 ID |
| `plugin_config` | jsonb | 플러그인별 설정. Zod 검증 필수 |
| `terms_url` | text | 운영자가 확인한 이용약관 URL |
| `status` | enum | `draft`, `pending_review`, `active`, `suspended` |
| `min_interval_ms` | int | 도메인별 최소 요청 간격. 하한 2000ms |
| `approved_at` / `approved_by` | timestamptz / text nullable | 승인 감사 정보 |
| `created_at` / `updated_at` | timestamptz | 생성·변경 시각 |

### 5.2 `crawl_site_entry_url`

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | 목록 URL 식별자 |
| `site_id` | uuid FK | `crawl_site` 소속 |
| `url` | text unique per site | 정규화된 `https` 목록 URL |
| `hostname` | text | URL에서 파생. 실행 전 허용 hostname 검증에 사용 |
| `enabled` | boolean | URL 단위 중지 가능 |
| `last_crawled_at` | timestamptz nullable | 마지막 시도 시각 |
| `etag` / `last_modified` | text nullable | 이후 조건부 요청 도입을 위한 저장 영역 |
| `created_at` / `updated_at` | timestamptz | 생성·변경 시각 |

마이그레이션은 새 enum, 두 테이블, `(site_id, enabled)`와 `(hostname)` 인덱스를 포함한다. `plugin_config`는 계약 변경 시 데이터 마이그레이션과 Zod 호환 전략을 함께 제공한다.

## 6. 실행 규칙과 안전 장치

활성화된 사이트의 각 URL은 다음 순서로만 실행한다.

1. 수집 전역 스위치가 명시적으로 활성인지 확인한다. 기본값은 비활성이다.
2. 사이트 상태가 `active`, URL 상태가 `enabled`인지 확인한다.
3. `https` URL, DNS 해석 전 URL 문법, 공개 hostname 정책을 검증한다. loopback·private IP·link-local·localhost·자격 증명이 포함된 URL은 거절한다.
4. 플러그인의 `validateEntryUrl`과 플러그인 설정 Zod 검증을 통과시킨다.
5. 해당 **entry URL의 경로**에 대한 robots.txt 허용 여부를 확인한다. robots 조회 실패 시 보수적으로 스킵한다.
6. 도메인별 rate limit과 robots `Crawl-delay`를 적용한다. 사이트 설정은 2초보다 짧게 만들 수 없다.
7. 식별 가능한 `INGEST_USER_AGENT`와 15초 AbortSignal을 사용해 정적 HTML만 요청한다.
8. 응답 크기 상한과 URL당 결과 수 상한을 적용한다. JS 렌더링, 로그인, CAPTCHA 우회, 링크 자동 추적은 하지 않는다.
9. 플러그인이 `RawPosting`으로 변환한 값은 기존 외부입력 검증·정규화 단계에서 다시 검증한다.
10. 공고 본문 전문과 HTML 응답은 저장·노출·오류 로그에 남기지 않는다.

여러 등록 URL은 독립적으로 실패한다. 하나의 URL robots 거절·HTTP 오류·HTML 구조 변경이 같은 사이트의 다른 URL이나 정부 API 수집을 막아서는 안 된다. 오류에는 단계, 짧은 사유, 대상 URL만 기록하며 응답 본문은 기록하지 않는다.

## 7. API

모든 사이트 관리 API는 `/api/v1` 아래에 두고 `X-Admin-Token`을 요구한다. 기존 `POST /ingestion/runs` 보호 방식과 같은 guard를 재사용한다.

| 메서드 | 경로 | 용도 |
| --- | --- | --- |
| `GET` | `/ingestion/plugins` | 선택 가능한 내장 플러그인과 설정 스키마 설명 조회 |
| `POST` | `/ingestion/crawl-sites` | 사이트와 복수 entry URL을 `draft`로 생성 |
| `GET` | `/ingestion/crawl-sites` | 사이트 목록과 상태·마지막 실행 요약 조회 |
| `GET` | `/ingestion/crawl-sites/:id` | 하나의 설정과 URL 목록 조회 |
| `PATCH` | `/ingestion/crawl-sites/:id` | 이름·설정·URL·간격 수정. 활성 사이트 변경 시 `pending_review`로 되돌림 |
| `POST` | `/ingestion/crawl-sites/:id/submit-review` | `draft → pending_review` 전환 |
| `POST` | `/ingestion/crawl-sites/:id/approve` | `pending_review → active` 전환 |
| `POST` | `/ingestion/crawl-sites/:id/suspend` | 즉시 수집 중지 |
| `POST` | `/ingestion/crawl-sites/:id/runs` | 승인된 사이트의 관리자 수동 수집 |

### A/E/X 사례

| 구분 | 사례 | 기대 결과 |
| --- | --- | --- |
| A | `generic-static-list`와 두 개의 HTTPS 목록 URL을 draft로 생성 | 201, 각 URL이 정규화되어 저장되고 플러그인 설정이 검증됨 |
| A | 승인된 사이트 수동 실행 | 해당 사이트 URL만 수집하고 기존 `ingestion_run` 요약을 반환 |
| E | 없는 `pluginId`, 필수 selector 누락, 중복 URL | 400 `VALIDATION_FAILED`, 네트워크 호출 없음 |
| E | 아직 `pending_review`인 사이트 실행 | 409 또는 skipped. 외부 호출 없음 |
| X | robots.txt 요청 실패·경로 거절 | 해당 URL skipped, 다른 URL·소스는 계속 실행 |
| X | 목록 HTML의 필수 필드 누락 | 문제 항목만 normalize 오류로 기록, HTML 원문 미저장 |
| X | private IP/localhost를 가리키는 URL | 400, SSRF 방지, DNS/HTTP 요청 없음 |

## 8. 기존 컴포넌트 변경 범위

- `src/job-mcp/types.ts`: `SourceAdapter` 계약은 유지한다. 관리 API용 플러그인/사이트 타입을 이 파일에 섞지 않는다.
- `src/job-mcp/adapters/html-crawl.adapter.ts`: 전역 allowlist를 직접 순회하는 단일 어댑터를 사이트별 configured adapter factory로 대체하거나, migration 기간에는 비활성 호환 shim으로 둔다.
- `src/modules/ingestion`: `CrawlSitesModule`, 엔티티, DTO, repository/service/controller, plugin registry, adapter factory를 소유한다.
- `src/config`: 글로벌 opt-in 및 관리자 토큰 환경변수를 Zod 환경 스키마로 검증한다.
- `docs/architecture/ingestion.md`, `docs/architecture/data-model.md`, `docs/api/rest-api.md`, `README.md`: 기본 정부 API 정책, 사이트 플러그인 구성, 신규 API 및 안전 모델을 반영한다.

공식 API인 Work24·Saramin과 공식 ATS API인 Greenhouse·Lever의 기존 어댑터는 이번 변경에서 동작을 바꾸지 않는다. Greenhouse/Lever을 플러그인으로 재구현하는 일은 MVP 이후 별도 이슈로 분리한다.

## 9. 검증 전략

### 단위 테스트

- 레지스트리가 알 수 없는 플러그인을 반환하지 않는지
- `generic-static-list`가 고정 HTML fixture에서 필수/선택 필드를 `RawPosting`으로 변환하는지
- selector 누락, 상대 URL, 잘못된 날짜, 중복 source key를 안전하게 처리하는지
- config Zod 검증, URL HTTPS·host·private-address 방어, 상태 전이가 네트워크보다 먼저 실패하는지
- entry URL의 robots 경로 판정, rate limit, timeout, URL별 실패 격리

### 통합·e2e 테스트

- 관리자 API 생성 → review 제출 → 승인 → 수동 수집의 전체 상태 전이
- 승인 전 수동 수집은 외부 fetch를 호출하지 않는지
- 두 URL 중 하나가 robots 거절이어도 나머지 URL의 공고가 기존 ingestion pipeline에 들어가는지
- `GET /ingestion/sources`가 정부 API와 활성 crawl site를 구분해 안전 상태를 노출하는지

최종 검증은 `pnpm lint && pnpm typecheck && pnpm test && pnpm build`를 실행한다. 수집 테스트는 고정 fixture와 mock fetch만 사용하며 실제 채용사이트 호출을 하지 않는다.

## 10. 비목표

- 일반 이용자의 무심사 URL 즉시 실행
- 사용자 JavaScript·스크립트 업로드 또는 실행
- 헤드리스 브라우저·동적 렌더링·로그인·CAPTCHA 우회
- 공고 상세 본문 전문 저장 또는 재노출
- 모든 채용사이트를 지원하는 범용 자동 추론
- 조건부 HTTP 캐시와 다중 페이지 탐색의 즉시 구현 (스키마 예약만 하고 후속 slice로 분리)

## 11. 후속 구현 순서

1. 이 설계를 기준으로 GitHub 이슈를 생성하고 Notion 카드에 링크한다.
2. 플러그인 인터페이스·registry·`generic-static-list` config schema와 unit test를 먼저 추가한다.
3. `CrawlSite` 엔티티·마이그레이션·관리 서비스와 상태 전이를 TDD로 추가한다.
4. configured adapter factory와 안전 가드를 기존 ingestion 실행 경로에 연결한다.
5. 관리자 API와 e2e 테스트를 추가한다.
6. 수집·데이터 모델·REST API 문서와 `.env.example`을 갱신한다.
7. 전체 검증 후 PR을 열고 Notion 카드를 `Review`로 전환한다.
