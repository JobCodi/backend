# 활성 공고 프로필 설계

## 목표

로그인 사용자는 조건 확정 뒤 하나의 활성 공고 프로필을 갖는다. 이후 방문 시 마지막 탐색 단계를 반복하지 않고 해당 프로필의 공고 피드로 진입하며, 매일 06:00 KST에 공고를 재수집·재매칭한다.

## 선택한 구조

- `job_profile`은 `app_user`와 1:1이며, 현재 활성 `discovery_session`을 가리킨다.
- 탐색 세션은 익명일 때 24시간 TTL을 유지한다. 인증된 사용자가 만든 세션은 활성 프로필 후보이므로 장기 TTL을 부여한다.
- 조건 확정이 완료되면 `ProfileService`가 사용자당 하나의 `job_profile`을 upsert한다. 새 조건을 확정하면 같은 프로필의 활성 세션을 새 세션으로 교체한다.
- `ProfileRefreshScheduler`는 매일 06:00 KST에 활성 프로필을 읽고, 각 활성 세션의 최신 피드를 collecting으로 전환한 뒤 기존 FeedService의 수집·중복 제거·점수 계산을 다시 실행한다.
- 기존 `IngestionSchedulerService`의 매일 예약은 제거해 동일 공고를 두 번 수집하지 않는다. 수집 및 재점수화의 예약 정본은 Profile 모듈이다.

## API

### `GET /api/v1/profiles/active`

Bearer 인증이 필요하다. 활성 프로필이 없으면 `{ profile: null }`, 있으면 `{ profile: { sessionId, status } }`를 반환한다.

| 경우 | 결과 |
| --- | --- |
| A: 인증 사용자에게 활성 프로필 존재 | 200, 활성 sessionId와 상태 |
| E: 인증 사용자는 있으나 프로필 없음 | 200, `profile: null` |
| X: 토큰 없음/잘못됨 | 401 |

## 프론트 흐름

- 로그인·회원가입 뒤 `/start`로 이동한 사용자는 `useActiveProfile`으로 API를 조회한다.
- 활성 프로필 상태가 `collecting`, `ready`, `collection_failed`이면 `routeForStatus`에 따라 즉시 `/feed/:sessionId`로 replace한다.
- 프로필이 없거나 대화/조건 확정 전 상태면 기존 `/start` 목표 입력을 유지한다.
- 새 세션 생성 및 이후 조건 확정 API에는 브라우저 bearer token을 자동 추가한다. 서버 렌더링 요청에는 토큰을 넣지 않는다.

## 보안·수명

- 프로필 API는 UserAuthGuard로 보호한다.
- 프로필이 가리키는 세션은 생성 시 소유 사용자 ID를 기록한다. 다른 사용자의 세션은 프로필로 활성화하지 않는다.
- 공고 원문은 계속 저장하거나 반환하지 않는다. 기존 score·reasons 계약을 그대로 사용한다.

## 검증

1. 서비스 단위 테스트: 조건 확정이 사용자 프로필을 upsert한다.
2. 서비스 단위 테스트: 06:00 스케줄러는 활성 프로필의 피드를 재실행하고 중복 호출을 피한다.
3. API 테스트: 인증 사용자의 활성 프로필 조회와 인증 실패를 검증한다.
4. 브라우저 E2E: 로그인 → 조건 확정 → 로그아웃/로그인 → `/start` 진입 시 feed로 이동하고 실제 공고가 렌더링되는지 확인한다.
