# 프로필 조건 버전 비교 API 계획

## Endpoint

`GET /api/v1/profiles/active/criteria-comparison`

인증된 사용자의 active profile session에서 최신 두 `SearchCriteriaVersion`을 조회한다. 각 버전은 backend `JobsService.count(queryFromCriteria(payload))`로 산정한 현재 검색 가능 공고 수를 포함한다.

## Response

```json
{
  "comparison": {
    "current": { "version": 3, "estimatedCount": 18, "payload": {} },
    "previous": { "version": 2, "estimatedCount": 12, "payload": {} }
  }
}
```

버전이 하나뿐이면 `previous`는 `null`이다. active profile이 없으면 `comparison`도 `null`이다.

## A/E/X

| 경우 | 응답 |
| --- | --- |
| A: 자신의 profile, 2개 이상 version | current + previous |
| A: 자신의 profile, 1개 version | current + previous null |
| E: active profile 없음 | `{ comparison: null }` |
| X: 인증 없음/잘못된 토큰 | 기존 UserAuthGuard 401 |

## 비범위

version rollback, profile 수정 lifecycle, client-side count·score 계산.
