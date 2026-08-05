# 내장 플러그인형 채용사이트 수집 구현 계획

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Issue:** #32

**Goal:** 정부 공식 API를 기본 활성으로 유지하면서, 관리자가 승인한 채용사이트별 복수 목록 URL에 검증된 내장 `generic-static-list` 플러그인을 적용해 기존 공고 수집 파이프라인으로 안전하게 수집한다.

**Architecture:** `modules/ingestion`이 사이트 설정과 플러그인 registry를 소유한다. 활성 `CrawlSite`는 `ConfiguredSiteAdapterFactory`가 기존 `SourceAdapter`로 조립해 `IngestionService`에 전달한다. 플러그인은 HTML과 선언형 설정을 `RawPosting[]`으로 변환할 뿐 DB·네트워크·환경 설정에 직접 접근하지 않는다.

**Tech Stack:** NestJS 11, MikroORM 6, PostgreSQL, TypeScript strict, Zod 4, Vitest/Jest.

---

### Task 1: 플러그인 계약과 `generic-static-list` 검증을 추가한다

**Objective:** 외부 HTML과 선언형 selector 설정 사이의 안전한 확장 경계를 만든다.

**Files:**
- Create: `src/modules/ingestion/plugins/builtin-crawl-plugin.ts`
- Create: `src/modules/ingestion/plugins/generic-static-list.plugin.ts`
- Create: `src/modules/ingestion/plugins/builtin-crawl-plugin.registry.ts`
- Create: `src/modules/ingestion/plugins/__tests__/generic-static-list.plugin.test.ts`

**Step 1: Write failing tests**

고정 HTML fixture에서 다음 설정으로 제목·회사명·상대 상세 URL·선택 필드를 `RawPosting`으로 변환하는 테스트를 작성한다.

```ts
const config = {
  itemSelector: ".job-card",
  titleSelector: ".title",
  linkSelector: "a.detail",
  companySelector: ".company",
  regionSelector: ".region",
};
```

필수 selector 누락, `http:` 링크, entry URL hostname 밖으로 벗어나는 링크, 빈 제목은 각각 결과에서 안전하게 제외되는 테스트를 추가한다.

**Step 2: Run red test**

Run: `pnpm vitest run src/modules/ingestion/plugins/__tests__/generic-static-list.plugin.test.ts`

Expected: FAIL — plugin module does not exist.

**Step 3: Implement minimal plugin boundary**

`BuiltinCrawlPlugin<Config>`에 `id`, `displayName`, `configSchema`, `validateEntryUrl`, `extract`를 둔다. `generic-static-list`는 HTML 파서 의존성을 새로 추가하지 않고, 현재 dependency 제약을 확인한 뒤 필요하면 경량·감사 가능한 parser를 한 개만 명시적으로 추가한다. selector 문자열·최대 항목 수만 허용하고 임의 코드 실행 기능은 넣지 않는다.

**Step 4: Run green test**

Run: `pnpm vitest run src/modules/ingestion/plugins/__tests__/generic-static-list.plugin.test.ts`

Expected: PASS.

**Step 5: Commit**

```bash
git add src/modules/ingestion/plugins
git commit -m "feat: 범용 목록 수집 플러그인 추가"
```

### Task 2: 사이트 설정 도메인 모델과 상태 전이를 추가한다

**Objective:** 사이트·목록 URL·승인 상태를 영속화하고 유효하지 않은 설정이 네트워크 경계에 도달하지 않게 한다.

**Files:**
- Create: `src/modules/ingestion/entities/crawl-site.entity.ts`
- Create: `src/modules/ingestion/entities/crawl-site-entry-url.entity.ts`
- Create: `src/modules/ingestion/crawl-site.service.ts`
- Create: `src/modules/ingestion/dto/crawl-site.dto.ts`
- Create: `src/modules/ingestion/__tests__/crawl-site.service.test.ts`
- Modify: `src/database/mikro-orm.config.ts`
- Modify: `src/modules/ingestion/ingestion.module.ts`

**Step 1: Write failing tests**

서비스 테스트로 draft 생성, `draft → pending_review → active → suspended` 전이, `active` 설정을 수정하면 `pending_review`로 되돌아가는 동작을 먼저 정의한다. `pluginId`/`pluginConfig`가 registry schema를 통과하지 못하거나 URL이 HTTPS가 아니면 저장 전에 실패해야 한다.

**Step 2: Run red test**

Run: `pnpm jest src/modules/ingestion/__tests__/crawl-site.service.test.ts --runInBand`

Expected: FAIL — service/entity does not exist.

**Step 3: Implement minimal entities and service**

`CrawlSite`에 source ID, 표시명, plugin ID/config, terms URL, 상태, 최소 2000ms 간격, 감사 timestamp를 둔다. `CrawlSiteEntryUrl`에는 URL·hostname·enabled·조건부 요청 metadata 자리만 둔다. DTO와 service에서 `https`, URL 자격 증명 부재, localhost/private/link-local/loopback hostname 거절을 적용한다.

**Step 4: Run green test**

Run: `pnpm jest src/modules/ingestion/__tests__/crawl-site.service.test.ts --runInBand`

Expected: PASS.

**Step 5: Commit**

```bash
git add src/modules/ingestion src/database/mikro-orm.config.ts
git commit -m "feat: 수집 사이트 설정과 승인 상태 추가"
```

### Task 3: 사이트 설정 마이그레이션을 만든다

**Objective:** 새 도메인 모델을 PostgreSQL에 안전하게 반영한다.

**Files:**
- Create: `src/database/migrations/Migration<timestamp>.ts`
- Modify: `docs/architecture/data-model.md`

**Step 1: Write migration expectation test**

엔티티 metadata와 migration SQL에 `crawl_site`, `crawl_site_entry_url`, FK, unique URL 제약, 상태 제약 또는 enum이 포함되는 테스트/검증 스크립트를 먼저 정의한다.

**Step 2: Run red verification**

Run: `pnpm mikro-orm migration:check`

Expected: 기존 schema와 새 entity 정의가 불일치하거나 migration이 없음.

**Step 3: Generate and inspect migration**

MikroORM migration 생성 후 SQL을 수동 검토한다. production schema sync는 사용하지 않는다.

**Step 4: Run green verification**

Run: `pnpm mikro-orm migration:check`

Expected: migration state has no pending schema diff for the new entities.

**Step 5: Commit**

```bash
git add src/database/migrations docs/architecture/data-model.md
git commit -m "feat: 수집 사이트 설정 마이그레이션 추가"
```

### Task 4: 승인된 사이트를 `SourceAdapter`로 조립한다

**Objective:** 활성 사이트만 기존 정규화·중복 제거 파이프라인에 연결한다.

**Files:**
- Create: `src/modules/ingestion/configured-site-adapter.factory.ts`
- Create: `src/modules/ingestion/__tests__/configured-site-adapter.factory.test.ts`
- Modify: `src/modules/ingestion/ingestion.service.ts`
- Modify: `src/modules/ingestion/ingestion.module.ts`

**Step 1: Write failing tests**

- active 사이트의 enabled URL만 adapter를 만든다.
- `pending_review`/`suspended` 사이트는 adapter가 없고 fetch가 호출되지 않는다.
- robots가 URL path를 거절하면 해당 URL만 skipped 된다.
- 첫 URL fetch가 실패해도 다음 URL은 계속 실행된다.
- `RawPosting`은 site의 stable source ID로 반환된다.

**Step 2: Run red test**

Run: `pnpm jest src/modules/ingestion/__tests__/configured-site-adapter.factory.test.ts --runInBand`

Expected: FAIL — factory does not exist.

**Step 3: Implement minimal adapter factory**

기존 `RobotsCache`, `DomainRateLimiter`, `FetchContext`를 재사용한다. entry URL의 실제 pathname으로 robots를 확인하고, URL별 오류를 `IngestionError`로 축적한다. HTML과 공고 본문은 entity·error·log에 저장하지 않는다.

`IngestionService.buildAdapters()`는 공식 API 및 mock seed와 configured site adapters를 함께 조립한다. 기존 전역 `html-crawl` adapter는 새 구성이 완료되면 제거하거나 명확한 deprecated 비활성 shim으로 남긴다. 기본값에서 어떤 대상 사이트도 크롤하지 않는다.

**Step 4: Run green tests**

Run: `pnpm jest src/modules/ingestion/__tests__/configured-site-adapter.factory.test.ts --runInBand`

Expected: PASS.

**Step 5: Commit**

```bash
git add src/modules/ingestion
git commit -m "feat: 승인된 수집 사이트를 어댑터로 연결"
```

### Task 5: 관리자 사이트 관리 API와 e2e 계약을 추가한다

**Objective:** 관리자만 사이트 설정을 생성·검토·승인·중지·수동 실행할 수 있게 한다.

**Files:**
- Modify: `src/modules/ingestion/ingestion.controller.ts`
- Create: `src/modules/ingestion/__tests__/ingestion.controller.test.ts`
- Modify: `test/happy-path.e2e-spec.ts` 또는 Create: `test/crawl-sites.e2e-spec.ts`
- Modify: `docs/api/rest-api.md`

**Step 1: Write failing controller/e2e tests**

`X-Admin-Token`이 없는 요청은 401, 잘못된 설정은 400, draft 생성은 201, review/approve 상태 전이는 성공, pending 사이트 수동 실행은 409 혹은 skipped이며 fetch를 부르지 않는 계약을 작성한다.

**Step 2: Run red test**

Run: `pnpm jest src/modules/ingestion/__tests__/ingestion.controller.test.ts --runInBand`

Expected: FAIL — route does not exist.

**Step 3: Implement routes and response DTO mapping**

`GET /ingestion/plugins`, `POST/GET/PATCH /ingestion/crawl-sites`, 상태 전이 routes, `POST /ingestion/crawl-sites/:id/runs`를 추가한다. 컨트롤러는 HTTP/DTO만 담당하고 상태 전이와 plugin validation은 service에 둔다.

**Step 4: Run green tests**

Run: `pnpm jest src/modules/ingestion/__tests__/ingestion.controller.test.ts --runInBand && pnpm test:e2e -- --runInBand`

Expected: PASS.

**Step 5: Commit**

```bash
git add src/modules/ingestion test docs/api/rest-api.md
git commit -m "feat: 수집 사이트 관리자 API 추가"
```

### Task 6: 환경·문서·legacy crawler 정리를 완료한다

**Objective:** 운영자가 실제로 안전 정책과 구성 방법을 이해하도록 계약을 갱신한다.

**Files:**
- Modify: `src/config/env.schema.ts`
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/architecture/ingestion.md`
- Modify: `docs/architecture/data-model.md`
- Modify: `docs/api/rest-api.md`
- Modify: `src/job-mcp/adapters/html-crawl.adapter.ts` 및 tests (제거/호환 선택에 맞춤)

**Step 1: Write failing config/document contract checks**

기본값이 사이트 크롤링 비활성인지, 최소 interval이 2000ms 미만으로 설정되지 않는지, 더 이상 전역 allowlist가 동작 경로가 아닌지를 테스트로 확정한다.

**Step 2: Run red test**

Run: `pnpm vitest run src/job-mcp/__tests__/html-crawl.adapter.test.ts`

Expected: FAIL — previous environment-driven behavior no longer matches the new contract.

**Step 3: Update configuration and docs**

새 global opt-in 변수와 admin token 사용법을 추가한다. 기존 `INGEST_HTML_CRAWL_ALLOWLIST`를 제거할 경우 upgrade note를 남기고, 유지할 경우 configured sites에 영향을 줄 수 없도록 명시한다. 정부 API 우선, active-only, no-body, robots/SSRF 규칙을 README와 세 아키텍처/API 문서에 일관되게 기록한다.

**Step 4: Run green test**

Run: `pnpm vitest run src/job-mcp/__tests__/html-crawl.adapter.test.ts`

Expected: PASS against the final legacy behavior or removed test replacement.

**Step 5: Commit**

```bash
git add src/config .env.example README.md docs src/job-mcp
git commit -m "docs: 플러그인형 수집 운영 정책 갱신"
```

### Task 7: 전체 회귀와 PR 준비를 수행한다

**Objective:** 실제 검증 근거를 만들고 Issue #32를 닫는 PR을 준비한다.

**Files:**
- Modify as needed: test fixtures only
- Create: `.git/pr-32-body.md` (temporary; commit하지 않음)

**Step 1: Run focused suites**

```bash
pnpm vitest run src/job-mcp src/modules/ingestion/plugins
pnpm jest src/modules/ingestion --runInBand
pnpm test:e2e -- --runInBand
```

**Step 2: Run complete verification**

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

**Step 3: Inspect change scope**

```bash
git diff origin/main...HEAD --check
git status --short
git log --oneline origin/main..HEAD
```

**Step 4: Push and create PR**

PR body must use `.github/PULL_REQUEST_TEMPLATE.md`, include `Closes #32`, all executed verification outputs, migration note, security safeguards, design document link, and Notion card status.

**Step 5: CI and merge path**

Check `gh pr checks --watch`. When the PR is mergeable and checks pass, squash merge, delete branch, update `main`, rerun full verification on `main`, confirm issue closure, and update the Notion card to `Done` with PR and verification evidence.
