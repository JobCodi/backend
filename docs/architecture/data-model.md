# 데이터 모델

PostgreSQL + MikroORM. 엔티티는 소유 도메인 모듈 안에 둔다 (`src/modules/<feature>/entities/`).

## 1. ERD

```text
discovery_session ──┬──< discovery_turn
                    ├──< search_criteria
                    └──< job_feed ──< job_feed_item >── job_posting
                                                            │
ingestion_run >──────────────────────────────────────────── ┘
                                                     (sourceId로 느슨하게 연결)
```

## 2. 엔티티

### discovery_session

익명 세션. 로그인이 없으므로 클라이언트는 세션 ID(UUID)를 로컬에 보관한다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `status` | enum | `interviewing` \| `criteria_ready` \| `collecting` \| `ready` \| `collection_failed` \| `abandoned` |
| `goal_input` | jsonb | 1단계 폼 입력. `GoalInput` 스키마 |
| `turn_index` | int | 완료된 턴 수. 0~5 |
| `criteria_draft` | jsonb | 턴마다 누적되는 `Partial<SearchCriteria>` |
| `filled_slots` | text[] | 채워진 슬롯 이름 |
| `agent_failures` | int | LLM 연속 실패 횟수. 3이면 폴백 |
| `created_at` / `updated_at` | timestamptz | |
| `expires_at` | timestamptz | `created_at + 24h`. 배치로 정리 |

인덱스: `(status, created_at)`, `(expires_at)`

### discovery_turn

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `session_id` | uuid FK | |
| `index` | int | 1~5 |
| `slot` | text | 이 턴이 노린 슬롯 |
| `question` | text | 에이전트 질문 |
| `choices` | jsonb | 선택지 배열 |
| `answer` | text | 사용자 답변 (선택지 라벨 또는 자유 입력) |
| `criteria_patch` | jsonb | 이 턴에서 추출된 조건 조각 |
| `estimated_count` | int | 이 턴 시작 시점의 예상 공고 수 |
| `latency_ms` | int | LLM 응답 지연 |
| `created_at` | timestamptz | |

유니크: `(session_id, index)`

> **답변 원문은 저장하되 로깅하지 않는다.** 조건 출처 표시와 재현에 필요하지만, 로그로 새어나가면 안 된다 (Rules.md).

### search_criteria

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `session_id` | uuid FK | |
| `version` | int | 1부터. 사용자 수정 시 증가 |
| `payload` | jsonb | `SearchCriteria` 전체 |
| `sources` | jsonb | 필드별 출처. `{ "techStack": { "turnIndex": 2 }, "regions": { "origin": "form" } }` |
| `rationale` | text | 에이전트가 남긴 확정 사유 |
| `confirmed_at` | timestamptz | 사용자 확인 시각. null이면 미확정 |
| `created_at` | timestamptz | |

유니크: `(session_id, version)`

### job_posting

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `source_id` | text | `work24`, `saramin`, ... |
| `source_key` | text | 소스 내 고유 ID |
| `dedupe_key` | text | 회사+제목+지역 해시 |
| `duplicate_of` | uuid FK nullable | 대표 공고 |
| `title` | text | |
| `company_name` | text | 정규화된 회사명 |
| `company_name_raw` | text | 원본 |
| `company_size` | enum nullable | `LARGE` \| `MID` \| `SMALL` \| `STARTUP` \| `PUBLIC` \| `FOREIGN` |
| `company_size_inferred` | boolean | 사원수로 추정한 값인지 |
| `job_family` | text nullable | taxonomy 코드 |
| `roles` | text[] | taxonomy 코드 |
| `region_code` | text nullable | `SEOUL`, `GYEONGGI`, `REMOTE`, ... |
| `region_detail` | text nullable | "강남구" |
| `employment_type` | enum-like text nullable | `FULL_TIME` \| `CONTRACT` \| `CONVERSION_INTERN` \| `EXPERIENCE_INTERN` \| `PROJECT` (기존 `INTERN`/`TEMP`는 읽기 호환) |
| `experience_levels` | text[] | 사용자 경력 코드: `ENTRY`, `YEAR_1` … `YEAR_9_PLUS`, `ANY` (기존 `INTERN`/`JUNIOR`는 읽기 호환) |
| `experience_requirement_kind` | text nullable | `ENTRY` \| `ANY` \| `RANGE` \| `MINIMUM` \| `MAXIMUM` \| `UNSPECIFIED`; 기존 행 null은 `UNSPECIFIED`로 읽음 |
| `min_experience_years` / `max_experience_years` | int nullable | 명시된 공고 경력 범위의 하한/상한 |
| `work_modes` | text[] | `ONSITE` \| `HYBRID` \| `REMOTE` |
| `work_schedule_flags` | text[] | `DAYTIME` \| `FLEXIBLE` \| `SHIFT_NIGHT` |
| `exclusion_flags` | text[] | `DISPATCH` \| `OUTSOURCED_ONSITE` \| `SHIFT_NIGHT` \| `RELOCATION`; 명시 단서만 저장 |
| `salary_min` / `salary_max` | bigint nullable | KRW 연봉 |
| `salary_text` | text nullable | "회사 내규에 따름" 같은 원문 |
| `tech_stack` | text[] | 추출된 키워드 |
| `keywords` | text[] | 매칭용 추출 키워드 |
| `url` | text | 원문 링크 |
| `posted_at` | timestamptz nullable | |
| `closes_at` | timestamptz nullable | null이면 상시채용 |
| `is_rolling` | boolean | 채용시 마감 |
| `content_hash` | text | 본문 변경 감지용. **본문 자체는 저장하지 않는다** |
| `status` | enum | `open` \| `likely_closed` \| `closed` |
| `missed_count` | int | 갱신 시 미발견 횟수 |
| `first_seen_at` / `last_seen_at` | timestamptz | |

유니크: `(source_id, source_key)`
인덱스: `(dedupe_key)`, `(status, closes_at)`, `(job_family, region_code, company_size)`, GIN on `tech_stack`, GIN on `keywords`

### user_job_preference

### user_refresh_token

Refresh token의 원문은 저장하지 않는다. 서명된 credential의 HMAC 해시와 폐기·대체 상태를 저장해 서버 측 회전과 재사용 차단을 수행한다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | refresh record 식별자 |
| `user_id` | uuid FK | `app_user`, 삭제 시 cascade |
| `token_hash` | varchar(64) unique | refresh credential 원문 대신 저장하는 HMAC-SHA256 해시 |
| `family_id` | uuid | login/register마다 새로 발급되며 회전된 refresh record가 공유하는 family 식별자 |
| `expires_at` | timestamptz | refresh credential 만료 시각 |
| `revoked_at` | timestamptz nullable | logout 또는 회전 뒤 폐기 시각 |
| `replaced_at` | timestamptz nullable | 회전되어 후속 token이 발급된 시각 |
| `created_at` | timestamptz | |

인덱스: `token_hash`(unique), `(family_id) WHERE revoked_at IS NULL`. access token은 이 테이블에 저장하지 않으며 refresh token은 매 사용 시 기존 record를 폐기하고 같은 family의 새 record를 만든다. logout은 이미 회전되어 폐기된 record도 조회해 그 family의 활성 record 전체를 폐기한다.

인증 사용자별 공고 저장/제외 상태다. 행이 없으면 `none`이다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK | `app_user`, 삭제 시 cascade |
| `job_id` | uuid FK | `job_posting`, 삭제 시 cascade |
| `preference` | varchar | `saved` \| `excluded` |
| `created_at` / `updated_at` | timestamptz | |

유니크: `(user_id, job_id)`. 인덱스: `(user_id, preference)`.

### user_job_application

사용자별 지원 파이프라인 항목이다. 관심 저장과 달리 지원 행동의 진행 상태를 기록하며, 공고 본문·이력서·외부 채용 사이트 인증 정보는 저장하지 않는다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid | 인증 사용자 식별자 |
| `job_id` | uuid FK | `job_posting`, 삭제 시 cascade |
| `status` | varchar(16) | `reviewing` \| `planned` \| `applied` \| `closed` |
| `planned_at` / `applied_at` | timestamptz nullable | 지원 예정 / 실제 지원 일시 |
| `note` | text nullable | trim, 최대 1000자 |
| `created_at` / `updated_at` | timestamptz | |

유니크: `(user_id, job_id)`. 인덱스: `(user_id, status)`. `applied`로 바꿀 때 지원일이 없으면 서버 시각을 기록하고, 이후 상태 변경에도 보존한다.

### job_feed / job_feed_item

| job_feed | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `session_id` | uuid FK | |
| `criteria_id` | uuid FK | 어느 조건 버전으로 만든 피드인지 |
| `status` | enum | `collecting` \| `ready` \| `failed` |
| `total_count` | int | |
| `source_summary` | jsonb | 소스별 수집 건수와 실패 사유 |
| `generated_at` | timestamptz | |

| job_feed_item | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `feed_id` | uuid FK | |
| `posting_id` | uuid FK | |
| `rank` | int | |
| `score` | int | 0~100 |
| `score_breakdown` | jsonb | 구성 요소별 점수 |
| `reasons` | jsonb | `MatchReason[]`. **필수** |
| `duplicate_source_ids` | text[] | 같은 공고가 발견된 다른 소스들 |

유니크: `(feed_id, posting_id)`, `(feed_id, rank)`

### admin_user

관리자 웹 콘솔 로그인 계정. 일반 구직자 세션(`discovery_session`)과 분리한다.

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `email` | varchar(320) unique | 소문자 정규화된 관리자 식별자 |
| `password_hash` | text | `scrypt$<salt>$<derived-key>` 형식. 평문 저장 금지 |
| `is_active` | boolean | 비활성 계정은 로그인·기존 session 모두 거절 |
| `created_at` / `updated_at` | timestamptz | |

초기 관리자는 서버 환경의 bootstrap 변수로 한 번 생성한다. access token은 DB에 저장하지 않는 HMAC 서명·만료 세션이며, secret 자체와 비밀번호는 어떤 API 응답에도 포함하지 않는다.

### crawl_site / crawl_site_entry_url

관리자가 승인하는 플러그인형 채용 사이트 설정. 사이트별로 여러 목록 URL을 둔다.

| crawl_site 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `source_id` | text unique | `site_<uuid>`, 수집 결과 `sourceId` |
| `display_name` | text | 운영·피드 요약 표시명 |
| `plugin_id` / `plugin_config` | text / jsonb | 코드에 등록된 내장 플러그인과 Zod 검증 설정 |
| `terms_url` | text | HTTPS 이용약관 URL |
| `status` | enum-like text | `draft` \| `pending_review` \| `active` \| `suspended` |
| `min_interval_ms` | int | 2000 이상 |
| `approved_at` / `approved_by` | timestamptz / text nullable | 승인 감사 정보 |

| crawl_site_entry_url 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `site_id` | uuid FK | 사이트 삭제 시 cascade |
| `url` / `hostname` | text / text | 등록된 HTTPS 목록 URL과 파생 hostname |
| `enabled` | boolean | URL 단위 중지 |
| `last_crawled_at`, `etag`, `last_modified` | nullable | 실행 기록과 이후 조건부 요청을 위한 저장 영역 |

유니크: `(site_id, url)`. 인덱스: `hostname`. 플러그인 설정과 URL은 저장·실행 전에 검증하며, HTML/공고 본문은 저장하지 않는다.

### ingestion_run

| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| `id` | uuid PK | |
| `trigger` | enum | `session` \| `scheduled` \| `manual` |
| `source_id` | text | |
| `status` | enum | `running` \| `succeeded` \| `partial` \| `failed` \| `skipped` |
| `skip_reason` | text nullable | "html crawl disabled", "robots disallow", ... |
| `query` | jsonb | 실행한 `NormalizedQuery` |
| `fetched_count` / `upserted_count` | int | |
| `errors` | jsonb | `{ stage, message, url? }[]`. **응답 본문은 담지 않는다** |
| `started_at` / `finished_at` | timestamptz | |

## 3. 핵심 값 객체

### GoalInput

```ts
interface GoalInput {
  readonly companySizes: readonly CompanySize[];   // 1개 이상
  readonly jobFamily: JobFamilyCode;
  readonly roles: readonly RoleCode[];
  readonly experienceLevel: ExperienceLevel;
  readonly regions: readonly RegionCode[];
  readonly employmentTypes: readonly EmploymentType[];
  readonly targetStartAt: TargetStartAt | null;
}
```

### SearchCriteria

```ts
interface SearchCriteria {
  readonly companySizes: readonly CompanySize[];
  readonly jobFamily: JobFamilyCode;
  readonly roles: readonly RoleCode[];
  readonly experienceLevel: ExperienceLevel;
  readonly regions: readonly RegionCode[];
  readonly employmentTypes: readonly EmploymentType[];
  readonly techStack: readonly string[];        // 최대 15, 각 32자
  readonly keywords: readonly string[];         // 최대 10, 각 32자
  readonly excludeKeywords: readonly string[];  // 최대 10, 각 32자
  readonly salaryMin: number | null;
  readonly weights: CriteriaWeights;            // 합 100
}

interface CriteriaWeights {
  readonly techMatch: number;
  readonly roleMatch: number;
  readonly regionMatch: number;
  readonly freshness: number;
}
```

### MatchReason

```ts
type MatchReasonKind = "match" | "caution" | "gap";

interface MatchReason {
  readonly kind: MatchReasonKind;
  readonly text: string;      // 사람이 읽는 한 문장
  readonly field?: string;    // "techStack", "regions", ...
}
```

## 4. 열거값

| 타입 | 값 |
| --- | --- |
| `CompanySize` | `LARGE`(대기업) `MID`(중견) `SMALL`(중소) `STARTUP`(스타트업) `PUBLIC`(공공·공기업) `FOREIGN`(외국계) |
| `ExperienceLevel` | `ENTRY`(신입) `INTERN`(인턴) `JUNIOR`(경력 3년 이하) |
| `EmploymentType` | `FULL_TIME` `CONTRACT` `INTERN` `TEMP` |
| `TargetStartAt` | `IMMEDIATE` `WITHIN_3M` `WITHIN_6M` `FLEXIBLE` |
| `RegionCode` | `SEOUL` `GYEONGGI` `INCHEON` `BUSAN` `DAEGU` `DAEJEON` `GWANGJU` `ULSAN` `SEJONG` `GANGWON` `CHUNGBUK` `CHUNGNAM` `JEONBUK` `JEONNAM` `GYEONGBUK` `GYEONGNAM` `JEJU` `REMOTE` |
| `TaxonomyKind` | `job_family` `role` `company_size` `region` `employment_type` |

## 5. Taxonomy

직군·역할은 코드 테이블이 아니라 **정적 상수**로 관리한다 (`src/contracts/taxonomy.ts`). 마이그레이션 없이 배포로 바뀌고, LLM 프롬프트에 그대로 주입되기 때문이다.

```text
JobFamily            Roles
────────────────     ──────────────────────────────────────────────────
DEV (개발)            BACKEND FRONTEND FULLSTACK MOBILE DEVOPS
                     DATA_ENGINEER ML_ENGINEER QA SECURITY EMBEDDED
PM (기획/PM)          PRODUCT_MANAGER SERVICE_PLANNER BIZ_PLANNER
                     PROJECT_MANAGER
DESIGN (디자인)        UX_UI BX_BRAND GRAPHIC PRODUCT_DESIGN
MARKETING (마케팅)     PERFORMANCE CRM CONTENT BRAND_MARKETING GROWTH
SALES (영업)          B2B_SALES B2C_SALES SALES_ENGINEER CS
DATA (데이터)          DATA_ANALYST BI_ANALYST DATA_SCIENTIST
CORPORATE (경영지원)    HR FINANCE ACCOUNTING LEGAL GA STRATEGY
MANUFACTURING (생산)   PRODUCTION QUALITY RND_ENGINEER FACILITY
```

소스별 분류 → JobCodi taxonomy 매핑은 `src/modules/ingestion/mappings/<sourceId>.ts`에 둔다. 매핑되지 않는 값은 `jobFamily: null`로 두고, 키워드 매칭으로만 처리한다. **추측해서 억지 매핑하지 않는다.**

## 6. 마이그레이션 규칙

- 스키마 변경은 항상 마이그레이션으로. 운영에서 `schema sync`를 쓰지 않는다 (Rules.md).
- `jsonb` 컬럼의 내부 스키마가 바뀌면 데이터 마이그레이션도 함께 작성한다. `payload`를 읽는 코드가 두 형태를 동시에 처리하는 상태를 남기지 않는다.
- 인덱스 추가는 `CONCURRENTLY`로.

## 관련 문서

- [아키텍처 개요](overview.md)
- [수집 파이프라인](ingestion.md)
- [REST API 명세](../api/rest-api.md)
