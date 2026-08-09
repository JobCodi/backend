# 마감 임박 인앱 리마인더 API 계획

## Endpoint

`GET /api/v1/applications/reminders`

인증된 user의 `reviewing`·`planned` application 중 `now < job.closesAt <= now + 3일`만 반환한다. 상시채용, 마감 완료, `applied`, `closed`는 제외한다. 최대 개수는 UI가 아니라 전체 목록으로 반환하고 UI가 5건까지 제시한다.

## A/E/X

| 경우 | HTTP | 응답 |
| --- | --- | --- |
| A: 소유한 D-3 이내 진행 공고 | 200 | `{ reminders: [...] }`, deadline asc |
| E: 조건을 만족하는 항목 없음 | 200 | `{ reminders: [] }` |
| X: 인증 없음/불량 token | 401 | user auth error envelope |

## 안전성

`userId`로 항상 scope한다. response는 application id, status, close time과 최소 공고 identity만 제공하며 메모·원문 내용은 포함하지 않는다. 이 endpoint는 기록을 변경하거나 알림을 발송하지 않는다.
