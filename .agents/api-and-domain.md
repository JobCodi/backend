# API·도메인 작업 프로필

## 변경 전

- 엔드포인트 계약은 `docs/api/rest-api.md`, 상태 변경은 `docs/architecture/data-model.md`와 관련 Service·테스트에서 확인한다.
- 입력은 DTO와 zod 경계에서 검증하고, 오류는 프로젝트의 도메인 예외·HTTP 필터 흐름에 맞춘다.
- 세션 상태 전이와 조건 버전은 기존 lifecycle 유틸리티를 우회하지 않는다.
- Entity 변경이 필요하면 기존 migration을 수정하지 않고 새 migration을 추가한다.

## 변경 후

- 모든 공고 응답에 `score`와 `reasons`가 함께 남는지 확인한다.
- 프롬프트, 키, 사용자 답변 원문, 공고 전문이 로그나 API 응답에 없는지 확인한다.
- 계약을 바꿨다면 REST 문서와 프런트 zod 스키마에 미칠 영향을 명시한다.
- `npm run lint && npm run typecheck && npm test && npm run build`를 실행한다.
