# 대화 설계 — 5턴 Discovery Interview

이 문서는 `src/agent`의 TypeChain 에이전트가 따르는 대화 규칙을 정의한다. 프롬프트 문자열의 정본은 `src/agent/prompts.ts`이고, 이 문서는 그 설계 근거다.

## 1. 대화의 목표

목표 입력 폼에서 받은 `GoalInput`을, 수집 어댑터가 실제로 질의할 수 있는 `SearchCriteria`로 번역한다.

```text
GoalInput                          SearchCriteria
─────────────────                  ─────────────────────────
companySizes: [중견]        →      companySizes: [중견]
jobFamily: 개발             →      jobFamily: 개발
experienceLevel: 신입       →      roles: [백엔드, 플랫폼]
                                   techStack: [Java, Spring, MySQL]
        + 대화 5턴          →      keywords: [금융, B2B]
                                   excludeKeywords: [교대근무, 파견]
                                   employmentTypes: [정규직]
                                   regions: [서울, 경기]
                                   weights: { techMatch: 40, ... }
```

## 2. 슬롯

에이전트는 5개 슬롯을 채우는 것을 목표로 한다. **순서는 고정하지 않는다** — 사용자 답변이 여러 슬롯을 동시에 채우면 에이전트가 다음 질문을 재선택한다.

| 슬롯 | 질문 의도 | 채우는 필드 | 미충족 시 기본값 |
| --- | --- | --- | --- |
| `role_detail` | 직군 안에서 실제 하고 싶은 일 | `roles`, `keywords` | `jobFamily`의 대표 role 전체 |
| `skills` | 보유·학습 중인 기술과 툴 | `techStack` | `[]` (기술 매칭 가중치 0으로) |
| `company_character` | 성장 단계, 원격 여부, 팀 규모, 도메인 | `keywords`, `companySizes` 보정 | 폼 입력값 유지 |
| `dealbreakers` | 절대 피하고 싶은 조건 | `excludeKeywords`, `employmentTypes` 보정 | `[]` |
| `priorities` | 무엇을 가장 중요하게 볼지 | `weights` | 균등 가중치 |

폼에서 이미 받은 `workModes`, `workScheduleFlags`, `exclusionFlags`, `includeStretchJobs`는 대화가 같은 내용을 다시 묻지 않는다. 대화 패치는 이 코드형 필드를 유효 enum으로만 교체할 수 있고, 빈 배열은 제한 없음을 뜻한다. 공고 원문에 없는 근무·제외 정보는 대화나 정규화기에서 추정하지 않는다.

### 슬롯별 질문 예시

**role_detail** (jobFamily = 개발)
> 개발 직군 안에서도 결이 꽤 다른데요, 어떤 쪽에 가장 끌리세요?
> `서버·API` `데이터 파이프라인` `프론트엔드` `앱` `인프라·DevOps` `아직 모르겠어요`

**skills**
> 지금 다룰 수 있거나 공부 중인 언어·프레임워크를 알려주세요. 공고 검색 키워드로 바로 씁니다.
> `Java/Spring` `Python/Django` `Node.js` `Go` `Kotlin` `직접 입력`

**company_character**
> 중견기업 위주로 보고 계신데, 회사 분위기 쪽에서 더 중요한 게 있을까요?
> `안정적인 조직` `빠르게 크는 곳` `재택·하이브리드 가능` `사수가 있는 팀` `특별히 없음`

**dealbreakers**
> 반대로, 이건 있으면 아예 안 볼 것 같은 조건이 있나요?
> `교대·야간 근무` `파견·도급` `계약직` `지방 근무` `없어요`

**priorities**
> 마지막입니다. 공고를 정렬할 때 뭘 제일 위로 올릴까요?
> `기술 스택이 맞는 곳` `신입을 명시한 곳` `집에서 가까운 곳` `연봉이 높은 곳`

## 3. 공고 수 피드백 루프

에이전트는 매 턴 시작 시 `count_jobs` 툴을 호출해 현재 누적 조건의 예상 공고 수를 확인한다. 이 숫자가 다음 질문의 방향을 결정한다.

| 구간 | 상태 | 질문 방향 | 예시 |
| --- | --- | --- | --- |
| `0 ~ 20` | 너무 좁음 | 조건 완화 | "서울만 보고 계신데, 경기권 판교·분당까지 넓혀도 괜찮을까요?" |
| `21 ~ 300` | 적정 | 선명화 | 남은 슬롯 중 우선순위가 높은 것 |
| `301+` | 너무 넓음 | 조건 강화 | "300건이 넘어서요, 기술 스택을 알려주시면 확 줄일 수 있어요." |

**중요:** 에이전트에게 이 숫자를 사용자에게 그대로 말하라고 강요하지 않는다. 자연스러운 경우에만 언급한다. "1,247건이 검색되었습니다" 같은 기계적 보고는 프롬프트에서 금지한다.

## 4. 턴 예산과 종료 조건

```text
turn 1 ─┬─ 필수
turn 2 ─┤
turn 3 ─┤
turn 4 ─┤
turn 5 ─┴─ 하드 리밋

조기 종료: 5개 슬롯 전부 충족 AND 예상 공고 수 21~300  →  commit_criteria 호출 가능
강제 종료: turn 5 완료  →  빈 슬롯을 기본값으로 채우고 commit_criteria 강제 호출
```

**턴 예산은 서버가 강제한다.** 에이전트 프롬프트에만 맡기지 않는다. `root NestJS app`의 `DiscoveryService`가 `turnIndex >= 5`이면 에이전트에 `mustCommit: true`를 전달하고, 그래도 `commit_criteria`를 호출하지 않으면 서버가 마지막 `criteriaPatch` 누적본으로 직접 확정한다.

## 5. 에이전트가 쓸 수 있는 툴

TypeChain `@Tool()`로 선언되는 것과, TypeMCP 서버에서 in-process로 합성되는 것이 나뉜다.

### TypeChain 자체 툴 (`src/agent`)

| 툴 | 입력 | 역할 |
| --- | --- | --- |
| `record_answer` | `{ slot, patch }` | 이번 턴 답변에서 추출한 조건 조각을 기록 |
| `commit_criteria` | `{ criteria, rationale }` | 조건 확정. 이후 턴 진행 중단 |

### TypeMCP 합성 툴 (`src/job-mcp`)

| 툴 | 입력 | 역할 |
| --- | --- | --- |
| `count_jobs` | `CriteriaQuery` | 현재 조건의 예상 공고 수 |
| `list_taxonomy` | `{ kind }` | 유효한 직군·역할·기업규모·지역 코드 조회 |

`search_jobs`, `get_job`은 MCP 서버에는 있지만 **대화 에이전트에는 노출하지 않는다.** 대화 중 실제 공고 목록을 읽으면 에이전트가 특정 공고에 대한 인상을 근거로 질문하게 되고, 이는 확정 전 단계에서 편향을 만든다.

## 6. 환각 방지

조건 필드는 자유 텍스트를 허용하지 않는다.

| 필드 | 제약 |
| --- | --- |
| `jobFamily`, `roles` | taxonomy 코드만. `list_taxonomy`로 조회 가능 |
| `companySizes` | 6개 열거값 |
| `regions` | 행정구역 코드 + `REMOTE` |
| `employmentTypes` | `FULL_TIME`, `CONTRACT`, `CONVERSION_INTERN`, `EXPERIENCE_INTERN`, `PROJECT` |
| `experienceLevel` | `ENTRY`, `YEAR_1`, `YEAR_2`, `YEAR_3`, `YEAR_4_TO_5`, `YEAR_6_TO_8`, `YEAR_9_PLUS`, `ANY` |
| `workModes`, `workScheduleFlags`, `exclusionFlags` | 각각 허용된 코드형 열거값만, 빈 배열은 제한 없음 |
| `includeStretchJobs` | boolean, 기본 `false` |
| `techStack` | 자유 텍스트 허용, 단 32자 이하 · 최대 15개 |
| `keywords`, `excludeKeywords` | 자유 텍스트 허용, 단 32자 이하 · 최대 10개 |
| `weights` | 4개 키, 합 100 |

`commit_criteria`의 zod 스키마가 이를 강제하고, 위반 시 LangChain Core가 검증 오류를 반환해 에이전트가 재시도한다. 3회 연속 실패하면 서버가 기본값으로 확정한다.

## 7. 시스템 프롬프트 원칙

`src/agent/prompts.ts`가 정본. 프롬프트에 반드시 포함되는 규칙:

1. **한 턴에 질문은 하나.** 여러 개를 묶어 묻지 않는다.
2. **선택지를 항상 함께 제시한다.** 자유 입력만 요구하지 않는다.
3. **면접관처럼 굴지 않는다.** 역량을 평가하는 게 아니라 검색 조건을 좁히는 대화다.
4. **모른다는 답을 존중한다.** "아직 모르겠어요"는 유효한 답이고, 그 슬롯은 기본값으로 넘긴다.
5. **공고 수를 기계적으로 보고하지 않는다.**
6. **조언하지 않는다.** "그 스택은 요즘 수요가 적어요" 같은 커리어 조언은 범위 밖이다.
7. **한국어로 응답한다.** 존댓말, 문장은 짧게.

## 8. 실패 처리

| 상황 | 처리 |
| --- | --- |
| LLM 호출 타임아웃 (30초) | 해당 턴을 스킵하고 폴백 질문(고정 문구) 제시 |
| LLM 연속 3회 실패 | 대화를 중단하고 폼 입력값만으로 조건 확정. 사용자에게 안내 |
| `commit_criteria` 스키마 검증 3회 실패 | 서버가 누적 `criteriaPatch`로 직접 확정 |
| 사용자가 대화를 이탈 | 세션 `abandoned`. 24시간 내 재진입 시 이어서 진행 |

## 관련 문서

- [PRD](prd.md)
- [아키텍처 개요](../architecture/overview.md)
- [REST API 명세](../api/rest-api.md)
