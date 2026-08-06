# Issue #38 QA evidence

`POST /api/v1/sessions/:id/turns`의 HTTP 상태 코드를 `200 OK`로 정정한 뒤, 실제 Docker PostgreSQL과 mock-seed ingestion을 이용해 전체 사용자 여정을 점검했다.

## Browser evidence

| Screen | Evidence |
| --- | --- |
| 조건 확인 | [criteria-flow.png](criteria-flow.png) |
| 공고 피드 | [feed-flow.png](feed-flow.png) |

두 화면 모두 실제 API가 반환한 세션 데이터를 표시한다. 피드에서는 6개 공고의 점수와 매칭 근거가 표시되며, 조건 확인 화면에서는 목표 입력·대화 결과·기본값이 분리되어 표시된다.

## Verified flow

1. 목표 입력으로 세션 생성
2. 5회 대화 답변 제출 — 각 `POST /sessions/:id/turns`가 `200 OK`
3. 조건 확정
4. mock-seed ingestion 완료 대기
5. 이유가 포함된 점수화 공고 피드 확인
6. 관리자 로그인, Bearer 세션 검증, 수집 플러그인·대시보드 확인

## Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
DATABASE_URL=postgresql://… INGEST_MOCK_ENABLED=true pnpm test:e2e
```
