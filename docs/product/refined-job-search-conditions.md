# 세분화된 공고 탐색 조건 설계

> 관련 Issue: [#86](https://github.com/JobCodi/backend/issues/86)
>
> 이 문서는 JobCodi의 목표 입력, Discovery 대화, 조건 확정, 공고 정규화 및 피드 매칭에서 사용하는 조건 모델의 제품 정본이다.

## 1. 목표와 원칙

현재 목표 입력은 기업 규모, 직군, 세부 직무, 경력 구분, 지역, 고용 형태, 입사 가능 시점만 받는다. 이 설계는 사용자가 **지원 가능한 공고를 빠르게 찾고 원치 않는 공고를 줄이도록** 조건을 구체화한다.

다음 원칙을 지킨다.

1. **30초 시작 유지:** 시작 화면에서는 기존 필수 항목과 즉시 가치가 큰 선택만 노출한다. 상세 조건은 접힌 `더 정교하게 찾기`에서 선택 사항으로 제공한다.
2. **검색 가능성 우선:** 코드형 조건은 소스 데이터에서 안정적으로 추출·정규화할 수 있는 범위만 즉시 hard filter 또는 scoring에 사용한다.
3. **숨기기보다 설명:** 원문에서 확실히 판별되지 않는 제외 조건은 공고를 단정적으로 숨기지 않고 `caution` 근거로 표시한다.
4. **도전 공고 통제:** 조건 차이 공고를 보고 싶은 사용자는 명시적으로 허용한다. 허용하지 않으면 강한 불일치 공고를 피드에서 제외한다.
5. **하위 호환:** 이미 저장된 세션·프로필의 조건 payload는 새 필드 기본값으로 유효하게 해석되어야 한다.
6. **토큰과 원문 보호:** 기존 REST JWT 경계와 공고 본문 미저장 정책을 변경하지 않는다.

## 2. 조건 계층과 입력 UX

### 2.1 기본 조건 — 첫 화면에서 즉시 선택

| 조건 | 형태 | 값 | 기본값 | 매칭 처리 |
| --- | --- | --- | --- | --- |
| 기업 규모 | 다중 | 대기업, 중견기업, 중소기업, 스타트업, 공공·공기업, 외국계 | 필수 | 기존 company size match |
| 직군·세부 직무 | 단일 + 다중 | 기존 taxonomy | 직군 필수 | 기존 role match |
| 경력 구간 | 단일 | 아래 §3 | 필수 | experience match |
| 희망 지역 | 다중 | 기존 광역권 + 원격 | 빈 값은 전국 | region match |
| 고용 형태 | 다중 | 정규직, 계약직, 전환형 인턴, 체험형 인턴, 프로젝트형 | 빈 값은 제한 없음 | employment match |
| 입사 가능 시점 | 단일 | 즉시, 1개월 이내, 3개월 이내, 6개월 이내, 협의 가능 | 협의 가능 | 대화 참고, 현재 filter 아님 |

### 2.2 더 정교하게 찾기 — 접힌 선택 영역

| 조건 | 형태 | 값 | 1차 동작 |
| --- | --- | --- | --- |
| 출퇴근 방식 | 다중 | 출근, 하이브리드, 완전 원격 | 명시된 공고에는 match/gap, 미기재는 caution |
| 근무 시간 | 다중 | 일반 주간, 유연근무 선호, 교대·야간 가능, 교대·야간 제외 | `교대·야간 제외`는 강한 제외 조건으로도 기록 |
| 제외 조건 | 다중 | 파견, 도급·외주 상주, 교대·야간, 지방 발령 | 명시된 공고에는 hard exclude, 미기재는 caution |
| 도전 공고 | 단일 | 정확히 맞는 공고 우선, 일부 조건 차이도 보기 | 기본은 정확히 맞는 공고 우선 |
| 산업/도메인 | 다중 | IT/SaaS, 금융·핀테크, 커머스, 콘텐츠, 게임, 헬스케어, 제조, 교육, 공공, 기타 | 2차: keyword 기반 scoring |
| 기술·도구 | 태그 | 최대 15개, 32자 이하 | 기존 techStack과 통합 |
| 직무 확장 범위 | 단일 | 정확한 세부 직무만, 인접 직무 허용, 직군 전체 허용 | 2차: role expansion |
| 최소 희망 연봉 | 금액/미설정 | 연 단위 원화 | 2차: salary match, 미기재 caution |

`상관없음`은 저장 코드로 만들지 않는다. 다중 선택 조건에서 빈 배열은 제한 없음, 단일 선택 조건에서 `null`은 미설정을 뜻한다. 이렇게 해야 공고 데이터의 `미기재`와 사용자의 `무관`을 혼동하지 않는다.

## 3. 경력 조건

### 3.1 사용자 경력 구간

경력은 실제 지원 가능 범위를 나타내는 단일 코드다. `인턴`은 고용 형태로만 표현한다.

| 코드 | 화면 표시 | 사용자 실무 경력 | 공고 우선 범위 |
| --- | --- | --- | --- |
| `ENTRY` | 신입 | 0년 | 신입, 인턴, 경력 무관, 신입·경력 |
| `YEAR_1` | 1년차 | 0~1년 | 신입, 경력 무관, 0~1년, 1년 이하 |
| `YEAR_2` | 2년차 | 1~2년 | 경력 무관, 1~2년, 1~3년, 2년 이하 |
| `YEAR_3` | 3년차 | 2~3년 | 경력 무관, 2~3년, 1~3년, 3년 이하 |
| `YEAR_4_TO_5` | 4~5년차 | 3~5년 | 경력 무관, 3~5년, 3년 이상, 5년 이하 |
| `YEAR_6_TO_8` | 6~8년차 | 5~8년 | 경력 무관, 5~8년, 5년 이상, 8년 이하 |
| `YEAR_9_PLUS` | 9년차 이상 | 8년 이상 | 경력 무관, 8년 이상 |
| `ANY` | 경력 무관 | 공고 경력 요건으로 제한하지 않음 | 모든 공고 |

### 3.2 공고 정규화

공고에서는 다음을 독립적으로 보존한다.

- `experienceRequirementKind`: `ENTRY`, `ANY`, `RANGE`, `MINIMUM`, `MAXIMUM`, `UNSPECIFIED`
- `minExperienceYears`: 기존 필드, 값이 없는 경우 `null`
- `maxExperienceYears`: 신규 필드, 값이 없는 경우 `null`
- `experienceText`: 원문 전체가 아니라 현재와 같이 추출 가능한 짧은 메타데이터로 제한

정규화 예시는 다음과 같다.

| 공고 표현 | kind | min | max |
| --- | --- | ---: | ---: |
| 신입 | `ENTRY` | 0 | 0 |
| 경력 무관 / 신입·경력 | `ANY` | null | null |
| 경력 1~3년 | `RANGE` | 1 | 3 |
| 2년 이상 | `MINIMUM` | 2 | null |
| 5년 이하 | `MAXIMUM` | null | 5 |
| 미기재/해석 불가 | `UNSPECIFIED` | null | null |

### 3.3 매칭 정책

1. `ANY`와 `UNSPECIFIED`은 제외하지 않는다. `ANY`는 match, `UNSPECIFIED`은 caution이다.
2. 사용자 경력 구간이 공고 범위와 겹치면 match다.
3. 사용자의 최대 경력이 공고 최소 요구보다 낮거나, 사용자의 최소 경력이 공고 최대 요구보다 높으면 mismatch다.
4. `includeStretchJobs=false`인 경우 명시적 mismatch 공고는 feed 후보에서 제외한다.
5. `includeStretchJobs=true`인 경우 mismatch 공고는 유지하되 `gap` 이유와 명확한 감점을 준다.
6. 최소 경력만 명시된 공고는 사용자의 범위가 최소값에 닿으면 match, 그렇지 않으면 gap이다. 추정해서 match로 바꾸지 않는다.

## 4. 근무·고용·제외 조건

### 4.1 고용 형태

기존 `INTERN`, `TEMP`는 사용자가 이해하기 어렵고 소스마다 의미가 다르다. 다음 5개로 분리한다.

| 코드 | 표시 | 정규화 기준 |
| --- | --- | --- |
| `FULL_TIME` | 정규직 | 정규직 명시 |
| `CONTRACT` | 계약직 | 기간제/계약직 명시 |
| `CONVERSION_INTERN` | 전환형 인턴 | 정규직 전환 가능/채용연계형 인턴 명시 |
| `EXPERIENCE_INTERN` | 체험형 인턴 | 체험형/전환 미명시 인턴 |
| `PROJECT` | 프로젝트형 | 프리랜서, 프로젝트 계약, 외주 프로젝트 명시 |

기존 저장값 `INTERN`은 migration 시 `EXPERIENCE_INTERN`, `TEMP`는 `CONTRACT`로 해석한다. 데이터 원문이 충분할 때만 전환형으로 승격한다.

### 4.2 출퇴근 방식과 근무 시간

| 필드 | 코드 | 정규화 단서 |
| --- | --- | --- |
| `workModes` | `ONSITE`, `HYBRID`, `REMOTE` | 출근, 하이브리드/재택 병행, 완전 재택/원격 |
| `workScheduleFlags` | `DAYTIME`, `FLEXIBLE`, `SHIFT_NIGHT` | 주간, 유연근무, 교대/야간/당직 |

공고에 근무 방식·시간이 미기재인 경우 `null`/빈 배열로 유지한다. 사용자가 해당 조건을 고른 경우 미기재 공고는 과도한 감점이나 제외 대신 `caution`을 부여한다.

### 4.3 강한 제외 조건

| 코드 | 공고에서 명시적으로 감지할 단서 | 처리 |
| --- | --- | --- |
| `DISPATCH` | 파견, 인력 파견 | hard exclude |
| `OUTSOURCED_ONSITE` | 도급, 외주 상주, 고객사 상주 | hard exclude |
| `SHIFT_NIGHT` | 교대, 야간, 당직 | hard exclude |
| `RELOCATION` | 지방 발령, 순환 근무, 전국 배치 | hard exclude |

정규화기가 해당 단서를 **명시적으로** 감지한 경우에만 hard exclude한다. 누락된 정보를 근거로 제외하지 않는다. `excludeKeywords` 자유 텍스트는 기존과 동일하게 보조 검색/감점에 쓰되, 위 코드형 조건과 혼합하지 않는다.

### 4.4 도전 공고

`includeStretchJobs`는 기본 `false`다.

- `false`: 경력·고용 형태·강한 제외 조건에서 명시적 불일치가 있으면 후보에서 제외한다.
- `true`: 강한 제외 조건은 항상 제외한다. 경력/고용 형태 불일치 공고는 남기고 `gap` 사유와 감점을 적용한다.

이 구분은 사용자가 원치 않는 근무 형태를 다시 보지 않도록 보장하면서, 경력 기준만 완화해 도전 기회를 탐색하게 한다.

## 5. 데이터 모델과 API 계약

### 5.1 `GoalInput`

첫 화면에 필요한 선택을 아래처럼 확장한다. 모든 새 필드는 기본값을 가져 이전 payload를 허용한다.

```ts
interface GoalInput {
  companySizes: CompanySize[];
  jobFamily: JobFamilyCode;
  roles: RoleCode[];
  experienceLevel: ExperienceLevel;
  regions: RegionCode[];
  employmentTypes: EmploymentType[];
  targetStartAt: TargetStartAt | null;
  workModes: WorkMode[];                 // default []
  workScheduleFlags: WorkScheduleFlag[]; // default []
  exclusionFlags: ExclusionFlag[];       // default []
  includeStretchJobs: boolean;           // default false
  selectedCrawlSites?: CrawlSourceId[];
}
```

### 5.2 `SearchCriteria`

`SearchCriteria`는 GoalInput 새 필드를 그대로 가진다. `criteriaPatchSchema`에는 사용자 대화가 수정할 수 있는 `workModes`, `workScheduleFlags`, `exclusionFlags`, `includeStretchJobs`를 추가한다.

`industryCodes`, `roleExpansion`, `salaryMin`은 2차 slice에서 계약에 추가한다. 현 `salaryMin`은 대화 기반 자유 값으로 이미 존재하므로, 2차에서 UI와 명확한 salary policy를 연결한다.

### 5.3 `JobPosting`

공개 공고 응답은 다음 필드를 추가한다.

```ts
experienceRequirementKind: ExperienceRequirementKind;
maxExperienceYears: number | null;
workModes: WorkMode[];
workScheduleFlags: WorkScheduleFlag[];
exclusionFlags: ExclusionFlag[];
```

`RawPosting`에는 소스 어댑터가 해당 정보를 제공할 수 있도록 `workModeText`, `workScheduleText`, `employmentTypeText`, `experienceText`를 유지·확장한다. raw 텍스트는 정규화 후 저장하지 않는다.

### 5.4 호환과 migration

1. `search_criteria.payload`는 jsonb이므로 새 필드 default를 읽기 경계에서 주입한다.
2. `job_posting`에는 `max_experience_years`, `experience_requirement_kind`, `work_modes`, `work_schedule_flags`, `exclusion_flags`를 migration으로 추가한다.
3. 기존 `experience_levels`는 새 코드로 매핑한다: `ENTRY → ENTRY`, `INTERN → ENTRY`, `JUNIOR → YEAR_1`.
4. 기존 `employment_type`은 §4.1의 규칙으로 읽기/재수집 시 변환한다. 기존 row를 일괄 추정 업데이트하지 않는다.
5. API와 contract는 transition 기간 동안 legacy enum을 읽을 수 있어야 한다. 쓰기는 새 코드만 허용하는 시점은 migration 완료와 frontend 배포 후 별도 release로 결정한다.

## 6. 피드 후보·점수·근거

후보 선정은 다음 순서다.

1. closed/likely closed 공고 제외
2. 강한 제외 조건과 명시적으로 일치하는 공고 제외
3. `includeStretchJobs=false`면 명시적 경력·고용 형태 불일치 제외
4. role/region/company/tech 기본 후보를 계산
5. 일치·불확실·불일치를 `match`, `caution`, `gap` 근거로 생성
6. 기존 score breakdown의 penalty에 경력/고용 형태 mismatch만 반영한다. 근무방식·근무시간의 미기재는 penalty가 아니라 caution이다.

사용자에게 보이는 이유 예시:

- `match`: "희망 경력 범위에 맞는 공고예요"
- `match`: "하이브리드 근무가 명시되어 있어요"
- `caution`: "근무 방식이 공고에 명시되지 않았어요"
- `gap`: "요구 경력이 희망 범위보다 높아요"
- `gap`: "희망 고용 형태와 달라요"

공고의 내부 코드나 애매한 추론 과정을 이유 문구에 노출하지 않는다.

## 7. Discovery 대화와 조건 확정 UX

- 기본 폼에서 사용자가 이미 선택한 세부 조건은 같은 내용을 다시 질문하지 않는다.
- 비어 있는 상세 조건 중 공고 수를 가장 잘 조절하는 항목을 우선 질문한다: 제외 조건 → 출퇴근 방식 → 기술/도구 → 산업/도메인 순서.
- `0~20`건에서는 강한 제외 조건을 완화할지 한 항목만 묻는다. 사용자가 거절하면 유지한다.
- `301+`건에서는 기술/도구 또는 산업/도메인 중 하나만 묻는다.
- 조건 확인 화면은 기본/상세 그룹을 나누고, 모든 새 필드에 form/turn/default/manual 출처를 표시한다.
- 목표 입력의 `더 정교하게 찾기`는 기본 접힘이며, 선택한 값이 있으면 요약 배지를 표시한다.

## 8. A/E/X 검증 기준

| 구분 | 경우 | 기대 결과 |
| --- | --- | --- |
| A | `YEAR_2`, 공고 `1~3년` | 후보 유지 + 경력 match 근거 |
| A | `ENTRY`, 공고 `경력 무관` | 후보 유지 + match 근거 |
| A | `YEAR_1`, 공고가 근무 방식 미기재, 하이브리드 선호 | 후보 유지 + caution 근거 |
| A | `includeStretchJobs=true`, `YEAR_1`, 공고 `3년 이상` | 후보 유지 + gap 근거 및 penalty |
| E | `SHIFT_NIGHT` 제외, 공고에 야간 근무 명시 | 도전 공고 설정과 무관하게 후보 제외 |
| E | `includeStretchJobs=false`, `ENTRY`, 공고 `3년 이상` | 후보 제외 |
| E | 불명확한 공고에 `DISPATCH` 제외 | 후보 유지 + 단정적 제외 없음 |
| X | legacy criteria payload에 새 필드 없음 | default로 파싱되어 기존 피드 동작 유지 |
| X | 잘못된 enum/50개 태그/과도한 문자열 | Zod validation error, 영속화·수집 없음 |

## 9. 구현 순서

### Slice A — backend contract와 정규화

1. enum/label/taxonomy 계약, legacy compatibility parser, unit test
2. GoalInput/SearchCriteria/patch/migration default, unit test
3. posting entity/migration 및 normalizer의 경력 범위·근무·제외 조건 parsing fixture test
4. feed candidate filter/scoring/reasons unit test
5. criteria/session/feed API contract + PostgreSQL E2E
6. REST API·data model·conversation design 문서 갱신

### Slice B — frontend 기본/상세 조건 UX

1. Zod schema/store/API payload와 taxonomy resolver 갱신
2. 기본 입력의 경력·고용 형태 및 접힌 상세 조건 UI
3. 조건 확인 편집과 source display
4. 피드 배지와 match/caution/gap 문구
5. memory-only auth flow에서 실제 로그인 → 조건 설정 → 대화 → 조건 확정 → feed browser QA

### Slice C — 2차 개인화

1. 산업/도메인 taxonomy와 source mapper
2. 기술/도구 tag UI와 role expansion policy
3. salary policy와 표시/미기재 caution
4. 공고 수·조건 수정률·원문 클릭률을 이용한 조정

## 10. 비범위

- 공고 원문 전문 저장 또는 재게시
- 사용자 프로필 외부 이력서 자동 수집
- 소스에 없는 근무/복지 정보를 LLM으로 사실처럼 추정
- 학력·전공·포트폴리오 필터의 즉시 hard filter
- 3년 이상 이직자 중심의 헤드헌팅/레퍼럴 워크플로
