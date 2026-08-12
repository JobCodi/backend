# 세분화 조건 계약과 공고 정규화 기반 구현 계획

> **For Hermes:** Codex CLI를 격리 worktree에서 실행하고, 각 작업의 TDD·diff 검토·독립 검증을 수행한다.

**Goal:** 세분화된 경력·근무·제외 조건을 backend 계약, 영속 모델, 정규화기에 추가하되 피드 후보 필터·점수와 frontend UX는 바꾸지 않는다.

**Architecture:** `src/contracts`를 정본으로 새 enum과 하위 호환 parser/default를 제공한다. `normalize.ts`는 원시 공고 텍스트에서 명시적인 경력 범위·고용/근무/제외 단서만 구조화하고, `JobPosting` 및 migration은 이를 영속화한다. `JobsService`는 새 필드를 DTO/업서트 경계에서 전달할 뿐 filtering/scoring은 다음 issue로 남긴다.

**Tech Stack:** NestJS 11, MikroORM 6, PostgreSQL, Zod 4, Vitest, Jest, pnpm.

---

## A/E/X 계약

| 구분 | 입력 | 결과 |
| --- | --- | --- |
| A | legacy goal payload에 새 조건 없음 | `workModes: []`, `workScheduleFlags: []`, `exclusionFlags: []`, `includeStretchJobs: false`로 parse |
| A | `경력 1~3년`, `하이브리드`, `교대근무`, `파견` | range `1..3`, `HYBRID`, `SHIFT_NIGHT`, `DISPATCH` 구조화 |
| E | 16개 초과 선택/잘못된 enum | Zod validation failure |
| X | 근무 방식/제외 단서가 없는 공고 | 빈 배열; 추정하지 않음 |

## Task 1: Failing contract tests 작성

**Files:**
- Modify: `src/contracts/contracts.test.ts`
- Modify: `src/contracts/criteria.test.ts`
- Modify: `src/job-mcp/__tests__/normalize-url.test.ts` 또는 신규 `normalize-conditions.test.ts`

1. 새 경력 enum, goal/criteria defaults, 제한 위반, posting response의 새 필드를 기대하는 test를 추가한다.
2. `parseExperienceRequirement`, work mode/schedule/exclusion parser의 public behavior test를 추가한다.
3. `pnpm vitest run src/contracts src/job-mcp/__tests__/normalize-conditions.test.ts`를 실행해 새 export/field 부재로 실패함을 확인한다.

## Task 2: Contract enum·schema 구현

**Files:**
- Modify: `src/contracts/enums.ts`
- Modify: `src/contracts/criteria.ts`
- Modify: `src/contracts/job-posting.ts`
- Modify: `src/contracts/taxonomy.ts`

1. 사용자 경력 구간, 공고 경력 requirement kind, 고용 형태, work mode/schedule/exclusion enum과 label을 추가한다.
2. GoalInput/SearchCriteria/CriteriaPatch에 새 상세 조건과 default를 추가한다.
3. JobPosting/NormalizedPosting에 max experience, requirement kind, work/schedule/exclusion 배열을 추가한다.
4. legacy serialized criterion payload를 새 default와 함께 parse한다.
5. focused test를 green으로 만든다.

## Task 3: Normalizer TDD 구현

**Files:**
- Modify: `src/job-mcp/normalize.ts`
- Test: `src/job-mcp/__tests__/normalize-conditions.test.ts`

1. 경력 `신입`, `무관`, `N~M년`, `N년 이상`, `N년 이하`, 미기재를 parser test-first로 구현한다.
2. 전환형/체험형 인턴과 project형의 order-sensitive parser를 구현한다.
3. 명시된 onsite/hybrid/remote, daytime/flexible/shift-night, dispatch/outsourced-on-site/relocation만 감지한다.
4. `normalizePosting`이 모든 새 normalized field를 반환하게 한다.

## Task 4: Entity·migration·upsert 경계

**Files:**
- Modify: `src/modules/jobs/entities/job-posting.entity.ts`
- Modify: `src/modules/jobs/jobs.service.ts`
- Create: `src/database/migrations/Migration20260812000000.ts`
- Test: 관련 jobs service test

1. 새 nullable/scalar 및 array columns를 Entity에 선언한다.
2. migration up/down에 `job_posting` columns를 추가/제거한다. 기존 값 추정 update는 하지 않는다.
3. `upsertNormalized`와 `toDto`가 새 field를 보존하도록 test-first로 수정한다.
4. migration check/dump로 ORM metadata와 SQL 일치 여부를 확인한다.

## Task 5: Docs와 전체 검증

**Files:**
- Modify: `docs/api/rest-api.md`
- Modify: `docs/architecture/data-model.md`
- Modify: `docs/product/conversation-design.md`

1. API request examples, data model columns, enums, 대화 슬롯/환각 방지 제약을 contract와 동기화한다.
2. `CI=1 corepack pnpm install --frozen-lockfile`
3. `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm mikro-orm migration:check && git diff --check`
4. 가능한 local Compose PostgreSQL에서 migration up + E2E를 실행한다. 유효 DB가 없으면 그 사실을 PR에 명시한다.
5. `codex review --base origin/main`을 실행하고 finding을 처리한다.

## Commit/PR

- 커밋: `feat: 세분화 조건 계약과 정규화 기반 추가`
- PR body에는 `Closes #88`, 테스트 출력, migration 검증 상태, 명시적 비범위(feed score/UI)를 기록한다.
