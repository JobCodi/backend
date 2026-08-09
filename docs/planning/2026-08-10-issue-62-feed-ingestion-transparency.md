# Issue #62 Feed 수집 투명성 백엔드 계획

## 범위

- `SourceSummaryEntry`에 필수 ISO 8601 UTC 필드 `attemptedAt`을 추가한다.
- `IngestionService.collectFor` 시작 시각 하나를 disabled/skipped, success/partial, failure 항목에 공통으로 기록한다.
- Feed REST 응답 문서에 필드 의미와 안전 경계를 명시한다.

## A/E/X

| 경우 | 계약 |
| --- | --- |
| A: 소스 수집 성공 또는 일부 성공 | 상태, 수집 건수, collection 시작 시각을 공개한다. |
| E: 설정상 소스 비활성 | `skipped`, 안전한 사유, 동일한 collection 시작 시각을 공개한다. |
| X: 어댑터 실패 | `failed`, 0건, 동일한 collection 시작 시각만 공개한다. |

내부 오류, 검색 query, secret, 원본 응답 본문, crawling 우회 정보는 응답하지 않는다. HTML crawling의 기본 비활성 및 빈 allowlist는 변경하지 않는다.

## 완료 기준

- 계약 테스트가 ISO datetime만 허용하고 필드 누락을 거부한다.
- 서비스 테스트가 모든 결과 경로에서 한 collection의 동일한 `attemptedAt`을 확인한다.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`를 통과한다.
