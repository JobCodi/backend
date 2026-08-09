# 일일 Feed 변화 요약 API 계획

`GET /api/v1/profiles/active/daily-summary`는 인증 사용자의 active profile session에 대해 마지막 scheduler refresh가 기록한 summary를 반환한다.

## A/E/X

| 경우 | HTTP | 응답 |
| --- | --- | --- |
| A: 성공한 scheduler refresh summary 존재 | 200 | `{ summary: { refreshDate, generatedAt, newCount, closingSoonCount, removedCount } }` |
| E: active profile 또는 summary 없음 | 200 | `{ summary: null }` |
| X: token 없음/불량 | 401 | user auth error envelope |

Summary는 user/session으로 scope하며, 공고 본문, URL, 사용자 메모를 응답하지 않는다.
