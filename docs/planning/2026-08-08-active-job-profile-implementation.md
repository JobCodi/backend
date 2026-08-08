# 활성 공고 프로필 구현 계획

> **For Hermes:** TDD 순서로 각 작업을 수행한다.

**Goal:** 조건 확정 뒤 사용자별 활성 공고 프로필을 저장하고, 다음 방문에는 즉시 피드를 보여 주며, 매일 06:00 KST에 재수집·재매칭한다.

**Architecture:** `job_profile`은 User와 현재 DiscoverySession을 1:1로 연결한다. Profile 모듈은 인증된 활성 프로필 API와 매일 스케줄을 소유하며, 피드 재생성은 기존 `FeedService`만 호출한다. 프론트는 프로필 조회를 통해 start 진입을 feed로 전환한다.

**Tech Stack:** NestJS 11, MikroORM/PostgreSQL, @nestjs/schedule, Next.js 16, TanStack Query, Jest.

---

### Task 1: 프로필 엔티티와 마이그레이션

**Files:**
- Create: `backend/src/modules/profiles/entities/job-profile.entity.ts`
- Create: `backend/src/database/migrations/Migration20260808010000.ts`
- Modify: `backend/src/database/mikro-orm.config.ts`

1. User 및 활성 Session FK를 가진 `job_profile`을 추가한다. `user_id`에 unique 제약을 둔다.
2. 세션에 nullable `owner_user_id`를 추가하는 migration과 엔티티 속성을 추가한다.
3. migration up/down과 ENTITIES 목록을 갱신한다.

### Task 2: 사용자 프로필 upsert 테스트와 서비스

**Files:**
- Test: `backend/src/modules/profiles/tests/profile.service.spec.ts`
- Create: `backend/src/modules/profiles/profile.service.ts`

1. 사용자당 하나의 profile을 만들고 새 session 확정 시 active session을 교체한다는 failing test를 작성한다.
2. test가 `ProfileService` 부재로 실패함을 확인한다.
3. `activateSession(ownerUserId, session)`을 최소 구현한다.
4. test green을 확인한다.

### Task 3: 조건 확정에 프로필 활성화 연결

**Files:**
- Modify: `backend/src/modules/criteria/criteria.service.ts`
- Modify: `backend/src/modules/criteria/criteria.module.ts`
- Test: `backend/src/modules/criteria/tests/criteria.service.spec.ts`

1. 소유 사용자가 있는 세션을 확정할 때 profile upsert를 호출한다는 failing test를 작성한다.
2. CriteriaService에 ProfileService를 주입해 수집 스케줄 직전에 활성화한다.
3. 익명 세션은 기존 흐름을 유지한다.
4. 관련 테스트를 green으로 만든다.

### Task 4: 활성 프로필 API 및 인증 세션 소유권

**Files:**
- Create: `backend/src/modules/profiles/profile.controller.ts`
- Create: `backend/src/modules/profiles/profile.module.ts`
- Modify: `backend/src/modules/sessions/sessions.controller.ts`
- Modify: `backend/src/modules/sessions/sessions.service.ts`
- Modify: `backend/src/modules/sessions/entities/discovery-session.entity.ts`
- Test: `backend/src/modules/profiles/tests/profile.controller.spec.ts`

1. `GET /profiles/active`의 인증 성공/프로필 없음/401 테스트를 먼저 작성한다.
2. UserAuthGuard로 endpoint를 보호하고 profile response DTO를 반환한다.
3. 세션 생성 요청의 bearer token이 있으면 소유 사용자 ID를 저장하고 장기 TTL을 부여한다.
4. invalid bearer token은 401, bearer가 없는 기존 익명 흐름은 유지한다.

### Task 5: 매일 06:00 프로필 피드 재생성

**Files:**
- Create: `backend/src/modules/profiles/profile-refresh-scheduler.service.ts`
- Modify: `backend/src/modules/profiles/profile.module.ts`
- Modify: `backend/src/modules/feed/feed.service.ts`
- Modify: `backend/src/modules/ingestion/ingestion-scheduler.service.ts`
- Test: `backend/src/modules/profiles/tests/profile-refresh-scheduler.service.spec.ts`

1. 활성 profile 각각에 대해 FeedService의 scheduled refresh가 한 번씩 호출된다는 failing test를 작성한다.
2. daily cron (`0 6 * * *`, `Asia/Seoul`)을 ProfileRefreshScheduler에 둔다.
3. `FeedService.refreshForSchedule`은 5분 수동 rate limit을 우회하지만 이미 collecting인 feed는 중복 실행하지 않는다.
4. 구 ingestion cron 예약을 제거하고 관련 test를 green으로 만든다.

### Task 6: 브라우저 bearer와 즉시 피드 진입

**Files:**
- Create: `frontend/src/lib/profile/use-active-profile.ts`
- Create: `frontend/src/lib/schemas/profile.ts`
- Modify: `frontend/src/lib/api/client.ts`
- Modify: `frontend/src/app/(flow)/start/page.tsx`
- Modify: `frontend/src/features/goal-intake/components/goal-intake-form.tsx`

1. `useActiveProfile`이 `GET /profiles/active`를 조회한다는 test 또는 schema parsing case를 먼저 작성한다.
2. client-side fetch에만 `sessionStorage` bearer token을 자동 추가한다.
3. start 페이지에 얇은 client redirect boundary를 추가한다. profile이 ready/collecting이면 feed로 replace하고, 없으면 기존 form을 렌더한다.
4. 세션 생성은 bearer를 자동 전달해 소유 user ID가 저장되게 한다.

### Task 7: 통합 검증

1. backend: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
2. frontend: `pnpm lint && pnpm typecheck && pnpm build`.
3. migration 적용 후 실제 backend/frontend를 기동한다.
4. register → 조건 확정 → logout/login → `/start` → feed 자동 전환을 browser QA로 검증한다.
5. 프로필 스케줄러 메서드를 직접 실행해 feed가 collecting→ready로 다시 전환하는 것을 API로 검증한다.
