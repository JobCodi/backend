# 지원 관리 보드 Backend API 계획

Frontend의 `2026-08-09-application-board-design.md`와 구현 순서를 공유한다.

## API A/E/X

| Endpoint | A | E | X |
| --- | --- | --- | --- |
| `GET /applications` | 인증 사용자 row만 반환 | 토큰 없음/무효는 401 | 빈 배열은 200 |
| `PUT /jobs/:jobId/application` | 멱등 생성 + saved 보장 | 없는 job 404 | saved 해제 후에도 row 재사용 |
| `PATCH /applications/:id` | status/date/note 부분 수정 | 1000자 초과 400, 타 사용자 404 | appliedAt 자동 생성 후 다른 상태에서도 보존 |

마이그레이션은 FK cascade와 `(user_id, job_id)` unique index를 포함한다. 알림·이력서·외부 사이트 자동 지원은 본 slice 범위가 아니다.
