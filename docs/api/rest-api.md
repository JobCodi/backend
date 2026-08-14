# REST API 명세 (v1)

base URL: `/api/v1`
인증은 endpoint별로 적용한다. 익명 discovery 세션은 UUID capability로 공개이고, 인증 소유 세션은 소유자 Bearer 인증이 필수다. 세션 생성은 Bearer 인증을 선택적으로 받아 소유자를 연결한다. 사용자 공고 선호, 지원 관리, 프로필 API는 Bearer 인증이 필수다.

모든 요청/응답은 `application/json; charset=utf-8`.

## 1. 공통 규약

### 세션 접근과 인증

`POST /sessions`는 인증 없이도 사용할 수 있다. Authorization bearer token이 유효하면 생성된 세션은 해당 사용자가 소유하고, bearer token이 없으면 익명 세션으로 생성된다. 세션 생성 요청에 잘못된 bearer token을 보내면 `401`이다.

익명 세션(`ownerUserId: null`)은 기존처럼 UUID를 24시간 동안 capability로 사용하는 공개 세션이다. 아래의 세션 범위 endpoint는 bearer token 없이 접근할 수 있다.

소유 세션(`ownerUserId`가 있는 세션)은 아래 모든 endpoint에 유효한 소유자 bearer token이 필요하다. bearer token이 없거나 잘못되었거나 다른 사용자의 token이면 모두 `404 SESSION_NOT_FOUND`를 반환한다. 이는 세션의 존재나 소유자를 노출하지 않기 위한 정책이다.

```text
GET   /sessions/:id
POST  /sessions/:id/turns
GET   /sessions/:id/criteria
PATCH /sessions/:id/criteria
POST  /sessions/:id/criteria/confirm
GET   /sessions/:id/feed
GET   /sessions/:id/feed/:itemId
POST  /sessions/:id/feed/refresh
```

### 오류 응답

```json
{
  "error": {
    "code": "SESSION_NOT_FOUND",
    "message": "세션을 찾을 수 없습니다.",
    "details": []
  }
}
```

| HTTP | code 예시 | 의미 |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | DTO 검증 실패. `details`에 필드별 사유 |
| 401 | `UNAUTHORIZED` | 인증이 필요하거나 로그인 자격 증명이 올바르지 않음 |
| 404 | `SESSION_NOT_FOUND` `JOB_NOT_FOUND` | |
| 409 | `CONFLICT` `SESSION_STATE_INVALID` | 중복 가입 또는 현재 상태에서 허용되지 않는 전이 |
| 422 | `TURN_BUDGET_EXCEEDED` | 5턴 초과 |
| 429 | `RATE_LIMITED` | |
| 503 | `AI_PROVIDER_UNAVAILABLE` `COLLECTION_FAILED` | |

**오류 메시지에 프롬프트, 프로바이더 키, 사용자 답변 원문을 담지 않는다.**

### 인증 규약

`Authorization: Bearer <accessToken>`을 사용하는 endpoint는 다음과 같다.

| 적용 범위 | 인증 방식 |
| --- | --- |
| 익명 discovery 세션의 조회·대화·조건·피드 | 공개. UUID capability를 사용하며 24시간 뒤 만료 |
| 인증 소유 discovery 세션의 조회·대화·조건·피드 | 필수. 소유자 Bearer token만 허용하며, 토큰 없음·오류·타 사용자는 존재 은닉을 위해 404 |
| `POST /sessions` | 선택. 유효한 Bearer가 있으면 생성 세션을 사용자에게 소유시킴; 잘못된 Bearer는 401 |
| 공고 선호, 지원 관리, 활성 프로필 API | 필수. 토큰이 없거나 유효하지 않으면 401 |

### 사용자 인증

#### `POST /auth/register`

이메일, 비밀번호, 표시 이름으로 사용자를 만들고 로그인 세션을 발급한다. 중복 이메일은 `409 CONFLICT`이며 오류 envelope의 `error.code`도 정확히 `CONFLICT`다.

```json
{
  "email": "user@example.com",
  "password": "at-least-eight-characters",
  "displayName": "홍길동"
}
```

백엔드 원본 응답은 `accessToken`, `refreshToken`, `expiresAt`, `refreshExpiresAt`, `user`를 포함한다. 새 `accessToken`은 짧은 수명의 API Bearer token(`typ: access`, `aud: user-api`, `jti`)이고, `refreshToken`은 access token 재발급 전용 credential(`typ: refresh`, `aud: user-refresh`, `jti`)이다. 롤아웃 중에는 이전에 발급되어 정확히 `userId`·`email`·`exp`만 가진 서명된 legacy access JWT를 인증 Bearer API 경계에서만, 그 JWT의 기존 `exp` 전까지 임시 허용한다. legacy JWT는 TTL을 연장하거나 DB에 저장하지 않으며 `/auth/refresh` 및 refresh credential으로는 절대 허용하지 않는다. 새 token의 `typ`·`aud` 검증은 완화하지 않는다. 두 token은 모두 백엔드↔Next BFF 서버 계약이며, 이 백엔드는 브라우저 cookie를 설정하거나 browser JavaScript에 token을 노출하지 않는다. BFF의 `HttpOnly`, `SameSite=Lax`(운영 환경에서는 `Secure`) cookie 매핑은 프런트엔드 구현 세부 사항이다.

#### `POST /auth/login`

이메일과 비밀번호로 로그인한다. 백엔드 원본 응답과 BFF의 토큰 처리 규칙은 회원가입과 같다. 잘못된 이메일 또는 비밀번호는 `401 UNAUTHORIZED`다.

```json
{
  "email": "user@example.com",
  "password": "at-least-one-character"
}
```

#### `GET /auth/me`

Bearer 인증이 필수이며, 현재 사용자 정보를 `{ "user": { "id", "email", "displayName" } }` 형태로 반환한다. 토큰이 없거나 유효하지 않으면 401이다.

#### `POST /auth/refresh`

Next BFF가 `HttpOnly` cookie에서 읽어 서버 측으로 전달하는 backend-only refresh credential을 요청 본문의 `refreshToken`으로 받는다. 이 endpoint를 브라우저 JavaScript에서 직접 호출하거나 이 backend가 refresh token을 cookie로 매핑하지 않는다.

```json
{ "refreshToken": "<backend-only-refresh-token>" }
```

성공하면 login/register와 같은 `accessToken`, `refreshToken`, `expiresAt`, `refreshExpiresAt`, `user`를 반환한다. refresh token은 매번 회전하며, 이전 token은 즉시 폐기되어 재사용·만료·서명 오류·빈 문자열·8 KiB(8,192자) 애플리케이션 credential 한도 초과·형식 오류·폐기 상태는 모두 `401 UNAUTHORIZED` 오류 envelope를 반환한다. access token은 이 endpoint에서 허용하지 않는다. `refreshToken` 필드가 없거나 문자열이 아니면 `400 VALIDATION_FAILED`다.

#### `POST /auth/logout`

동일한 backend-only `{ "refreshToken" }` 본문을 받고 해당 서버 측 refresh record family의 활성 record 전체를 폐기한 뒤 `204 No Content`를 반환한다. 같은 token·회전되어 이미 폐기된 token·서명 또는 형식이 잘못된 문자열·8 KiB(8,192자) 애플리케이션 credential 한도 초과 문자열로 반복 호출해도 token 유효성은 공개하지 않는다. `refreshToken` 필드가 없거나 문자열이 아니면 `400 VALIDATION_FAILED`다. logout 뒤에는 해당 family의 어떤 refresh token으로도 `/auth/refresh`를 호출할 수 없다.

### 페이지네이션

커서 기반. `?cursor=<opaque>&limit=20` (limit 최대 50).

```json
{ "items": [], "nextCursor": "eyJyIjoyMH0", "hasMore": true }
```

---

## 2. 세션

### `POST /sessions`

목표 입력을 받아 세션을 만들고 첫 질문을 반환한다.

**Request**

```json
{
  "goalInput": {
    "companySizes": ["MID", "LARGE"],
    "jobFamily": "DEV",
    "roles": ["BACKEND"],
    "experienceLevel": "ENTRY",
    "regions": ["SEOUL", "GYEONGGI"],
    "employmentTypes": ["FULL_TIME"],
    "targetStartAt": "WITHIN_3M",
    "workModes": ["HYBRID"],
    "workScheduleFlags": ["FLEXIBLE"],
    "exclusionFlags": ["DISPATCH"],
    "includeStretchJobs": false
  }
}
```

`experienceLevel`은 `ENTRY`, `YEAR_1`, `YEAR_2`, `YEAR_3`, `YEAR_4_TO_5`, `YEAR_6_TO_8`, `YEAR_9_PLUS`, `ANY`를 쓴다. `employmentTypes`는 `FULL_TIME`, `CONTRACT`, `CONVERSION_INTERN`, `EXPERIENCE_INTERN`, `PROJECT`를 쓴다. 새 상세 조건은 생략하면 각각 빈 배열과 `false`로 해석된다. 이전 직렬화 payload의 `INTERN`/`JUNIOR`, `INTERN`/`TEMP` 값은 읽기 호환 기간에 각각 새 경력·고용 코드로 해석한다.

**201**

```json
{
  "sessionId": "8f3a...",
  "status": "interviewing",
  "turn": {
    "index": 1,
    "slot": "role_detail",
    "question": "개발 직군 안에서도 결이 꽤 다른데요, 어떤 쪽에 가장 끌리세요?",
    "choices": [
      { "value": "BACKEND", "label": "서버·API" },
      { "value": "DATA_ENGINEER", "label": "데이터 파이프라인" },
      { "value": "DEVOPS", "label": "인프라·DevOps" },
      { "value": "__unsure__", "label": "아직 모르겠어요" }
    ],
    "allowsFreeText": true
  },
  "remainingTurns": 4
}
```

**201 — LLM 호출이 실패하거나 API 키가 없으면 세션은 정상 생성되고 결정론적 폴백 질문이 반환된다. 이 경우 응답에 `"fallback": true`가 붙는다.**

### `GET /sessions/:id`

```json
{
  "sessionId": "8f3a...",
  "status": "interviewing",
  "goalInput": { },
  "turnIndex": 2,
  "remainingTurns": 3,
  "filledSlots": ["role_detail", "skills"],
  "turns": [
    { "index": 1, "slot": "role_detail", "question": "...", "answer": "서버·API" }
  ],
  "expiresAt": "2026-08-01T02:00:00Z"
}
```

---

## 3. 대화

### `POST /sessions/:id/turns`

사용자 답변을 제출하고 다음 질문 또는 확정된 조건을 받는다.

**Request**

```json
{ "turnIndex": 2, "answer": "Java랑 Spring 공부하고 있어요", "choiceValue": null }
```

`turnIndex`는 화면에 표시된 질문의 `turn.index`를 그대로 보내야 한다. 서버는 같은 `turnIndex`가 재전송되면 LLM을 다시 실행하지 않고 저장된 다음 질문을 반환한다. `choiceValue`가 있으면 선택지를 고른 것, `answer`만 있으면 자유 입력이다. 둘 다 없거나 `turnIndex`가 현재 질문과 맞지 않으면 400/409.

**200 — 대화 계속**

```json
{
  "status": "interviewing",
  "turn": {
    "index": 3,
    "slot": "company_character",
    "question": "중견기업 위주로 보고 계신데, 회사 분위기 쪽에서 더 중요한 게 있을까요?",
    "choices": [ ],
    "allowsFreeText": true
  },
  "remainingTurns": 2
}
```

**200 — 조건 확정 (조기 종료 또는 5턴 소진)**

```json
{
  "status": "criteria_ready",
  "criteria": {
    "version": 1,
    "payload": {
      "companySizes": ["MID", "LARGE"],
      "jobFamily": "DEV",
      "roles": ["BACKEND"],
      "experienceLevel": "ENTRY",
      "regions": ["SEOUL", "GYEONGGI"],
      "employmentTypes": ["FULL_TIME"],
      "techStack": ["Java", "Spring", "MySQL"],
      "keywords": ["금융", "B2B"],
      "excludeKeywords": ["교대근무", "파견"],
      "salaryMin": null,
      "weights": { "techMatch": 40, "roleMatch": 30, "regionMatch": 20, "freshness": 10 }
    },
    "sources": {
      "techStack": { "origin": "turn", "turnIndex": 2 },
      "regions": { "origin": "form" },
      "weights": { "origin": "default" }
    },
    "rationale": "서버·API 중심 신입 포지션으로 좁히고, Java/Spring 스택 일치를 최우선으로 두었습니다.",
    "unfilledSlots": ["priorities"]
  },
  "estimatedCount": 143
}
```

**409** — `status`가 `interviewing`이 아닐 때
**422** — 이미 5턴을 소진했을 때

---

## 4. 조건

### `GET /sessions/:id/criteria`

최신 버전 조건을 반환한다. 형태는 위 `criteria` 객체와 동일.

### `PATCH /sessions/:id/criteria`

사용자가 조건을 직접 수정한다. 부분 업데이트이고, 호출하면 **새 버전이 생긴다.**

**Request**

```json
{ "regions": ["SEOUL"], "excludeKeywords": ["교대근무", "파견", "야간"] }
```

**200** — 새 버전 조건 + 갱신된 `estimatedCount`

전달된 필드만 교체한다. 배열 필드는 병합이 아니라 **교체**다.

### `POST /sessions/:id/criteria/confirm`

조건을 확정하고 수집을 시작한다.

**202**

```json
{ "status": "collecting", "feedId": "b21c...", "criteriaVersion": 1 }
```

수집은 비동기다. 클라이언트는 `GET /sessions/:id/feed`를 폴링한다 (권장 간격 2초, 최대 60초).

---

## 5. 피드

### `GET /sessions/:id/feed`

**200 — 수집 중**

```json
{
  "status": "collecting",
  "progress": { "completedSources": 2, "totalSources": 4 }
}
```

**200 — 완료**

```json
{
  "status": "ready",
  "feedId": "b21c...",
  "criteriaVersion": 1,
  "generatedAt": "2026-07-31T05:12:00Z",
  "totalCount": 143,
  "sourceSummary": [
    { "sourceId": "work24", "kind": "official-api", "displayName": "고용24", "fetched": 88,
      "status": "succeeded", "skipReason": null, "attemptedAt": "2026-07-31T05:11:40.123Z",
      "retrievalProjection": { "searchTerms": ["백엔드", "Node.js"], "regions": ["SEOUL"] } },
    { "sourceId": "saramin", "kind": "official-api", "displayName": "사람인", "fetched": 61,
      "status": "succeeded", "skipReason": null, "attemptedAt": "2026-07-31T05:11:40.123Z",
      "retrievalProjection": { "searchTerms": ["백엔드", "Node.js"], "regions": [] } },
    { "sourceId": "greenhouse", "kind": "ats-api", "displayName": "Greenhouse", "fetched": 12,
      "status": "succeeded", "skipReason": null, "attemptedAt": "2026-07-31T05:11:40.123Z" },
    { "sourceId": "html-crawl", "kind": "html-crawl", "fetched": 0,
      "displayName": "HTML crawl", "status": "skipped",
      "skipReason": "HTML crawling is disabled by configuration.",
      "attemptedAt": "2026-07-31T05:11:40.123Z" }
  ],
  "items": [
    {
      "id": "f9c2...",
      "rank": 1,
      "score": 92,
      "reasons": [
        { "kind": "match",   "field": "techStack", "text": "기술 스택 3개 일치 (Java, Spring, MySQL)" },
        { "kind": "match",   "field": "regions",   "text": "희망 지역 일치 (서울 강남)" },
        { "kind": "match",   "field": "experienceLevel", "text": "신입 채용 명시" },
        { "kind": "caution", "field": "excludeKeywords", "text": "제외 조건 '교대근무' 관련 언급이 없어 확인이 필요합니다" }
      ],
      "posting": {
        "id": "d7e1...",
        "title": "백엔드 개발자 (신입)",
        "companyName": "토스페이먼츠",
        "companySize": "MID",
        "companySizeInferred": false,
        "regionCode": "SEOUL",
        "regionDetail": "강남구",
        "employmentType": "FULL_TIME",
        "experienceLevels": ["ENTRY"],
        "salaryText": "회사 내규에 따름",
        "salaryMin": null,
        "techStack": ["Java", "Spring", "MySQL"],
        "url": "https://...",
        "postedAt": "2026-07-29T00:00:00Z",
        "closesAt": "2026-08-06T14:59:59Z",
        "isRolling": false,
        "sourceId": "saramin",
        "alsoFoundOn": ["work24"]
      }
    }
  ],
  "nextCursor": "eyJyIjoyMH0",
  "hasMore": true
}
```

`sourceSummary[].attemptedAt`은 해당 collection이 각 소스의 실행 여부를 결정하거나 수집을 시도한 시각의 ISO 8601 UTC 문자열이다. 한 collection의 모든 소스는 같은 시각을 사용하며, `skipped` 항목에도 포함된다. `retrievalProjection`은 실제로 시도한 소스가 공개해도 되는 검색어·지역만 선택적으로 제공하는 strict 객체다. 캐시·건너뜀 소스와 지원하지 않는 소스에서는 생략된다. 이 요약에는 내부 오류, 전체 검색 query, 요청 URL·파라미터, 자격 증명, 원본 응답 본문을 포함하지 않는다.

**200 — 실패**

```json
{
  "status": "failed",
  "generatedAt": "2026-07-31T05:12:00Z",
  "error": { "code": "COLLECTION_FAILED", "message": "채용 공고를 가져오지 못했습니다." },
  "sourceSummary": [ ],
  "retryable": true
}
```

실패 응답의 `generatedAt`은 수집 실패 완료 시각의 ISO 8601 UTC 문자열이다. 과거 데이터에 이 시각이 없으면 영속된 `createdAt`을 반환한다. 수집 중(`collecting`) 응답에는 이 필드가 없으며, 완료(`ready`) 응답의 기존 `generatedAt` 계약은 변경되지 않는다. 오류 객체에는 내부 프로바이더 오류를 포함하지 않는다.

**쿼리 파라미터**

| 파라미터 | 기본 | 설명 |
| --- | --- | --- |
| `cursor` | — | 페이지네이션 커서 |
| `limit` | 20 | 최대 50 |
| `sort` | `score` | `score` \| `recent` \| `deadline` |
| `minScore` | 0 | 이 점수 미만 제외 |
| `preference` | `all` | `all` \| `saved`. 인증 사용자의 `all` 피드는 제외한 공고를 숨기며, `saved`는 저장 공고만 반환 |

익명 세션에서 `Authorization: Bearer <token>`은 선택 사항이다. 헤더가 없으면 기존 공개 피드와 동일하게 동작하고, 제공한 token이 유효하지 않으면 401이다. 소유 세션은 공통 세션 접근 정책에 따라 유효한 소유자 bearer token이 필요하며, 미인증·잘못된 token·다른 사용자는 404를 받는다. 인증된 응답의 각 피드 항목에는 로그인 사용자의 `preference` (`saved` \| `excluded` \| `none`)가 포함된다.

### `GET /sessions/:id/feed/:itemId`

피드 항목 하나를 반환한다. 응답은 `GET /sessions/:id/feed`의 `items[]` 원소와 같은 형태다 (`score`, `reasons`, `posting`).

공고 상세 화면은 매칭 근거를 보여줘야 하므로 `GET /jobs/:id`가 아니라 이 엔드포인트를 쓴다. `GET /jobs/:id`는 공고 메타데이터만 주고 점수·근거가 없다. 세션에 속하지 않은 `itemId`는 `404 JOB_NOT_FOUND`.

### `POST /sessions/:id/feed/refresh`

같은 조건으로 수집을 다시 실행한다. `202`. 남용 방지를 위해 세션당 5분에 1회로 제한한다 (429).

---

## 6. 공고

### `GET /jobs/:id`

```json
{
  "id": "d7e1...",
  "title": "백엔드 개발자 (신입)",
  "companyName": "토스페이먼츠",
  "url": "https://...",
  "duplicates": [
    { "sourceId": "work24", "url": "https://..." }
  ],
  "status": "open"
}
```

> **공고 본문은 반환하지 않는다.** 메타데이터와 원문 링크만 제공한다. 근거는 [ingestion.md](../architecture/ingestion.md#5-저장-및-재노출-정책).

### `PUT /jobs/:jobId/preference`

인증이 필요하다. 사용자별 공고 상태를 멱등적으로 저장한다.

```json
{ "preference": "saved" }
```

`preference`는 `saved`, `excluded`, `none` 중 하나이며, `none`은 저장 행을 삭제한다. 응답은 `{ "jobId": "...", "preference": "saved" }` 형태다.

### 지원 관리 API

아래 endpoint는 모두 인증이 필요하다. 지원 관리 항목은 사용자·공고별로 유일하며 공고 원문, 이력서, 외부 사이트 인증 정보는 저장하지 않는다.

```text
GET   /applications
GET   /applications/reminders
PUT   /jobs/:jobId/application
PATCH /applications/:id
```

`PUT /jobs/:jobId/application`은 멱등적이다. 새 항목은 `reviewing`으로 생성하고 해당 공고를 `saved`로 보장한다.

```json
{
  "id": "application-uuid",
  "status": "planned",
  "plannedAt": "2026-08-12T09:00:00.000Z",
  "appliedAt": null,
  "note": "포트폴리오 정리 후 지원",
  "createdAt": "2026-08-09T01:00:00.000Z",
  "updatedAt": "2026-08-10T02:00:00.000Z",
  "job": {
    "id": "...",
    "title": "...",
    "companyName": "...",
    "url": "https://...",
    "closesAt": "2026-08-20T14:59:59.000Z",
    "isRolling": false
  }
}
```

`GET /applications/reminders`는 `reviewing` 또는 `planned` 상태이며 서버 시각부터 3일 이내 마감되는 사용자 소유 공고만 `{ "reminders": [...] }`로 deadline asc 반환한다. 상시채용, 마감 완료, `applied`, `closed` 항목은 포함하지 않는다. 항목은 application id, status, closesAt 및 최소 job identity만 포함하며 note는 포함하지 않는다.

| A/E/X | 사례 | 결과 |
| --- | --- | --- |
| A | 사용자 소유 D-3 예정 공고 | 200, reminders 목록 |
| E | 대상 없음 | 200, `{ "reminders": [] }` |
| X | 인증 없음 | 401 |

`PATCH /applications/:id`는 `status` (`reviewing` | `planned` | `applied` | `closed`), `plannedAt`, `appliedAt`, `note`(trim, 최대 1000자)를 부분 갱신한다. `applied` 전환 때 `appliedAt`이 없으면 서버 시각을 기록하며, 이후 상태 변경에도 기존 지원일은 보존한다. 타 사용자의 항목은 404로 응답한다.

| A/E/X | 사례 | 결과 |
| --- | --- | --- |
| A | 같은 job에 PUT 반복 | 같은 application을 반환, 중복 row 없음 |
| E | 1001자 note | 400 `VALIDATION_FAILED` |
| E | 타 사용자 id PATCH | 404 |
| X | applied 후 planned 전환 | `appliedAt` 유지 |

---

## 활성 프로필 조건 비교

### `GET /profiles/active/criteria-comparison`

인증된 사용자의 active profile에서 최신 조건과 직전 조건의 server-side 추정 공고 수를 반환한다. 활성 프로필 또는 조건이 없으면 `{ "comparison": null }`, 첫 조건 버전이면 `previous`는 `null`이다.

---

## 활성 프로필 변화 요약

### `GET /profiles/active/daily-summary`

인증된 사용자의 활성 프로필에 대해 마지막 일일 scheduler 갱신 결과를 반환한다.

```json
{
  "summary": {
    "refreshDate": "2026-08-09",
    "generatedAt": "2026-08-09T06:00:10.000Z",
    "newCount": 3,
    "closingSoonCount": 1,
    "removedCount": 2
  }
}
```

활성 프로필 또는 요약이 없으면 `{ "summary": null }`이다. summary는 scheduler refresh만 기록하며 수동 새로고침은 덮어쓰지 않는다. 인증 없음은 401이다.

---

## 7. Taxonomy

### `GET /taxonomy`

프론트가 폼 선택지를 그릴 때 쓴다. 응답은 정적이므로 `Cache-Control: public, max-age=3600`.

```json
{
  "jobFamilies": [
    { "code": "DEV", "label": "개발", "roles": [
      { "code": "BACKEND", "label": "백엔드" },
      { "code": "FRONTEND", "label": "프론트엔드" }
    ]}
  ],
  "companySizes":    [{ "code": "LARGE", "label": "대기업" }],
  "regions":         [{ "code": "SEOUL", "label": "서울" }],
  "employmentTypes": [{ "code": "FULL_TIME", "label": "정규직" }],
  "experienceLevels":[{ "code": "ENTRY", "label": "신입" }]
}
```

---

## 8. 운영

### `GET /health`

```json
{ "status": "ok", "db": "ok", "ai": { "provider": "anthropic", "reachable": true } }
```

### `GET /ingestion/sources`

각 소스의 활성 상태와 컴플라이언스 정보. 운영자가 어떤 소스가 왜 꺼져 있는지 확인한다.

```json
{
  "sources": [
    {
      "id": "work24", "kind": "official-api", "displayName": "고용24 채용정보",
      "enabled": true, "disabledReason": null,
      "compliance": { "termsUrl": "https://...", "respectsRobotsTxt": false,
                      "requiresOptIn": false, "minIntervalMs": 200 }
    },
    {
      "id": "site_9f2c", "kind": "html-crawl", "displayName": "예시 채용",
      "enabled": false,
      "disabledReason": "INGEST_HTML_CRAWL_ENABLED is not true.",
      "compliance": { "termsUrl": "https://example.com/terms", "respectsRobotsTxt": true,
                      "requiresOptIn": true, "minIntervalMs": 2000 }
    }
  ]
}
```

### 관리자 로그인 API

최초 운영자는 서버 환경의 `ADMIN_BOOTSTRAP_EMAIL`, 16자 이상 `ADMIN_BOOTSTRAP_PASSWORD`, 32자 이상 `ADMIN_SESSION_SECRET`을 설정해 생성한다. bootstrap 계정은 이미 존재하면 덮어쓰지 않는다. 비밀번호 평문·해시·session secret은 응답, 로그, API 문서 예시에 노출하지 않는다.

```text
POST /admin/auth/login    { email, password } → { accessToken, expiresAt, admin: { email } }
GET  /admin/auth/me       Authorization: Bearer <accessToken>
```

로그인 세션은 서버가 HMAC으로 서명하고 기본 1시간 뒤 만료된다. 관리자 UI는 access token을 브라우저 `sessionStorage`에만 보관한다. `ADMIN_TOKEN`은 기존 서버 자동화의 `X-Admin-Token` 호환용이며 브라우저에 배포하거나 저장하지 않는다.

### `POST /ingestion/runs`

관리자 수동 수집. `Authorization: Bearer <accessToken>` 또는 호환 `X-Admin-Token`으로 보호한다.

### 수집 사이트 관리자 API

아래 API는 모두 `Authorization: Bearer <accessToken>` 또는 호환 `X-Admin-Token`이 필요하다. `GET /ingestion/sources`는 기존처럼 공개 상태 조회이며, 활성 `CrawlSite`의 adapter도 목록에 포함된다.

```text
GET   /ingestion/plugins
GET   /ingestion/crawl-sites
POST  /ingestion/crawl-sites
PATCH /ingestion/crawl-sites/:id/status
POST  /ingestion/crawl-sites/:id/runs
```

사이트 생성은 내장 plugin ID와 해당 plugin 설정, HTTPS terms/entry URL, 2000ms 이상의 최소 간격을 검증한다. 상태 전이는 `draft → pending_review → active → suspended`만 가능하며, 사이트별 수동 실행은 `active` 상태에서만 가능하다. `pending_review` 등 미승인 사이트의 실행 요청은 `409 Conflict`로 거절되고 수집을 시작하지 않는다.

---

## 9. MCP 엔드포인트 (opt-in)

`MCP_HTTP_ENABLED=true`일 때만 마운트된다.

```text
POST /mcp     Streamable HTTP (JSON-RPC)
GET  /mcp     SSE 스트림
```

노출되는 툴: `search_jobs`, `count_jobs`, `get_job`, `list_taxonomy`.

이 엔드포인트는 인증을 내장하지 않는다. 공개 배포 시 리버스 프록시나 API 게이트웨이에서 인증을 걸어야 한다. 상세는 [overview.md](../architecture/overview.md#31-typemcp-서버가-두-곳에서-쓰이는-이유).

## 관련 문서

- [아키텍처 개요](../architecture/overview.md)
- [데이터 모델](../architecture/data-model.md)
- [대화 설계](../product/conversation-design.md)
