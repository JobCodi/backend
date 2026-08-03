# 수집·MCP 작업 프로필

## 경계 확인

- 의존 방향 `contracts → job-mcp → agent → src`를 지킨다.
- NestJS `src`는 CJS·레거시 데코레이터, `src/esm/job-mcp`와 `src/esm/agent`는 ESM·Stage 3 데코레이터다. ESM 런타임 값은 NestJS 영역에서 `importInternalEsm()`으로 불러온다.
- TypeMCP 생성자 입력은 `unknown`으로 받고 타입 가드로 검증한다.

## 수집 안전성

- HTML 크롤링은 기본 비활성·빈 allowlist를 유지한다. 도메인 하드코딩, robots 우회, 로그인 접근, UA 위장을 추가하지 않는다.
- 공식 API를 우선하고, 요청 간격·타임아웃·실패 격리·응답 본문 비저장을 유지한다.
- 정규화, 중복 제거, 스코어링 변경은 이유가 포함된 결과 계약을 보존한다.

## 검증

- 어댑터 단위 테스트와 관련 패키지 테스트를 추가·갱신한다.
- 필요하면 API의 동적 import 경계와 MCP stdio/HTTP opt-in 설정을 함께 점검한다.
- 전체 `lint`, `typecheck`, `test`, `build`를 실행한다.
