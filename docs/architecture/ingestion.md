# 수집 파이프라인과 컴플라이언스

## 1. 원칙

**공식 API가 기본이고, HTML 수집은 관리자 승인된 내장 플러그인 사이트에만 허용한다.**

국내 주요 채용 사이트 상당수는 이용약관에서 자동 수집을 금지한다. 기본 설정만으로 특정 사이트를 수집하거나 약관을 위반하면 안 된다. 따라서:

- 공식 API 어댑터는 기존 API 키·보드 설정이 있을 때만 활성화된다.
- 관리자는 내장 plugin ID, plugin 설정, 이용약관 URL, 하나 이상의 HTTPS 목록 URL을 등록한다. 사용자 JavaScript·임의 명령은 받지 않는다.
- 등록 사이트는 `draft → pending_review → active → suspended` 상태를 거치며 **`active` 상태만** adapter로 조립된다.
- `INGEST_HTML_CRAWL_ENABLED=true`가 아니면 active 사이트도 비활성으로 보고 외부 요청을 만들지 않는다.
- 등록 사이트의 모든 활성 entry URL hostname이 `INGEST_HTML_CRAWL_ALLOWLIST`에 있어야 한다. allowlist는 쉼표로 구분하며 공백과 대소문자를 정규화한다. 비어 있거나 hostname 하나라도 빠지면 사이트 adapter를 비활성화한다.

## 2. SourceAdapter 인터페이스

모든 소스는 같은 인터페이스를 구현한다. 공식 API든 크롤러든 상위 파이프라인에서는 구분되지 않는다.

```ts
export interface SourceAdapter {
  readonly id: string;                    // "work24", "saramin", ...
  readonly kind: SourceKind;              // "official-api" | "ats-api" | "html-crawl"
  readonly displayName: string;
  readonly compliance: SourceCompliance;

  /** 환경설정만으로 판단 가능한 활성 여부. 네트워크를 타지 않는다. */
  isEnabled(): boolean;

  /** 비활성 사유. isEnabled()가 false일 때 운영자에게 보여준다. */
  disabledReason(): string | null;

  search(query: NormalizedQuery, ctx: FetchContext): Promise<SourceSearchResult>;
}

export interface SourceCompliance {
  /** 이용약관 URL. 운영자가 확인할 수 있게 노출한다. */
  readonly termsUrl: string;
  /** robots.txt를 확인해야 하는 소스인가. html-crawl은 항상 true. */
  readonly respectsRobotsTxt: boolean;
  /** 운영자 opt-in이 필요한가. */
  readonly requiresOptIn: boolean;
  /** 도메인당 최소 요청 간격(ms). */
  readonly minIntervalMs: number;
}
```

## 3. 구현되는 어댑터

| id | kind | 활성 조건 | 커버리지 |
| --- | --- | --- | --- |
| `work24` | `official-api` | `INGEST_WORK24_API_KEY` | 고용24(워크넷) 채용정보. 중소·중견 전반, 공공기관 |
| `saramin` | `official-api` | `INGEST_SARAMIN_API_KEY` | 사람인 오픈 API. 국내 전 규모 |
| `greenhouse` | `ats-api` | 항상 (회사 보드 slug 목록 필요) | Greenhouse를 쓰는 스타트업·외국계 공개 job board |
| `lever` | `ats-api` | 항상 (회사 slug 목록 필요) | Lever를 쓰는 스타트업 공개 job board |
| `site_<uuid>` | `html-crawl` | site가 `active`이고 마스터 스위치와 hostname allowlist를 모두 통과 | 관리자가 승인한 내장 플러그인 사이트의 목록 URL |

### 3.1 ATS 어댑터에 대한 메모

Greenhouse(`boards-api.greenhouse.io`)와 Lever(`api.lever.co`)는 **회사가 자기 채용 공고를 공개하려고 제공하는 공식 JSON 엔드포인트**다. 인증이 없고 문서화되어 있으며, 회사가 자사 사이트에 공고를 임베드하려고 쓰는 것과 같은 경로다. 크롤링이 아니라 공개 API 소비다.

대신 **어느 회사 보드를 볼지는 설정으로 관리한다** (`config/ats-boards.json`). 회사 slug를 무작위로 열거하는 행위는 하지 않는다.

## 4. 크롤러 가드

`active` 수집 사이트의 각 entry URL은 요청 전에 아래를 전부 통과해야 한다. 하나라도 실패하면 그 URL만 스킵되고 `ingestion_run.errors`에 사유가 기록된다.

```text
1. 마스터 스위치      INGEST_HTML_CRAWL_ENABLED === "true"        아니면 사이트 adapter 비활성
2. hostname allowlist 모든 활성 entry URL hostname이 설정에 포함       아니면 사이트 adapter 비활성
3. 승인 상태          CrawlSite.status === "active"               아니면 adapter 미생성
4. URL 경계           HTTPS·공개 hostname·자격증명 없음             아니면 저장/실행 거절
5. 플러그인 검증      내장 plugin config와 entry URL 검증           아니면 해당 URL 스킵
6. robots.txt        User-agent 매칭 후 entry path Disallow 아님   캐시 TTL 6시간
7. Crawl-delay       robots.txt의 Crawl-delay ≥ 설정값이면 그걸 사용
8. 레이트리밋         도메인별 토큰 버킷, 사이트별 최소 2초 간격
9. User-Agent        INGEST_USER_AGENT (연락처 URL 포함)
```

플러그인은 선언형 selector와 제한된 필드 매핑만 받는다. 로그인, CAPTCHA 우회, JavaScript 실행, 헤드리스 렌더링 및 URL 자동 확장은 지원하지 않는다.

### 4.1 robots.txt 처리

- `https://<host>/robots.txt`를 6시간 캐시.
- 우리 User-Agent 토큰(`JobCodiBot`)에 매칭되는 그룹을 먼저 찾고, 없으면 `*` 그룹을 쓴다.
- `Disallow: /`면 그 도메인 전체를 스킵한다.
- robots.txt를 가져오지 못하면(네트워크 오류, 5xx) **보수적으로 스킵한다.** 없는 것으로 간주하지 않는다.
- `Allow`가 `Disallow`보다 긴 경로 매칭이면 `Allow`가 이긴다 (최장 일치 규칙).

### 4.2 하지 않는 것

- 로그인이 필요한 페이지에 접근하지 않는다.
- CAPTCHA나 봇 탐지를 우회하지 않는다.
- User-Agent를 브라우저로 위장하지 않는다.
- 헤드리스 브라우저로 JS 렌더링을 강제하지 않는다. 정적 HTML에서 읽히지 않으면 그 소스는 포기한다.
- 페이지네이션을 무한히 따라가지 않는다. 쿼리당 최대 3페이지.

## 5. 저장 및 재노출 정책

수집한 데이터를 어디까지 저장하고 노출할지는 저작권과 직결된다.

| 항목 | 저장 | 노출 |
| --- | --- | --- |
| 공고 제목 | ✅ | ✅ |
| 회사명 | ✅ | ✅ |
| 근무지, 고용형태, 경력조건, 마감일 | ✅ | ✅ (사실 정보) |
| 급여 정보 | ✅ | ✅ |
| 기술 스택 (추출된 키워드) | ✅ | ✅ |
| 원문 URL | ✅ | ✅ |
| **공고 본문 전문** | ❌ | ❌ |
| 본문에서 추출한 키워드·해시 | ✅ | 매칭 근거로만 |
| 회사 로고 이미지 | ❌ (URL만) | 원본 URL 참조 |

**공고 본문 전문은 저장하지 않는다.** 매칭에 필요한 것은 키워드와 구조화된 메타데이터이지 원문이 아니다. 본문은 파싱 직후 키워드 추출에만 쓰고 버린다. 저장하는 것은 `contentHash`(변경 감지용)뿐이다.

사용자에게 보여주는 것은 항상 **메타데이터 + 매칭 근거 + 원문 링크**다. 상세 내용을 읽으려면 원 사이트로 이동한다.

## 6. 정규화

각 소스의 원본 응답은 `RawPosting`으로 받고, 공통 `NormalizedPosting`으로 변환한다.

```text
RawPosting (소스별 형태)
    │
    ├─ 회사명 정규화     "(주)토스페이먼츠" → "토스페이먼츠"   접두/접미 법인격 제거
    ├─ 지역 매핑        "서울 강남구" → { code: "SEOUL", detail: "강남구" }
    ├─ 기업규모 매핑     소스별 코드 → 6개 열거값. 없으면 사원수로 추정
    ├─ 직군/역할 매핑    소스별 분류 → JobCodi taxonomy (매핑 테이블)
    ├─ 경력 파싱        "신입/경력" → ["ENTRY", "EXPERIENCED"]
    ├─ 급여 파싱        "3,200만원 이상" → { min: 32000000, currency: "KRW" }
    ├─ 기술 스택 추출    제목 + 본문에서 사전 매칭
    └─ 마감일 파싱      "채용시 마감" → closesAt: null, isRolling: true
         │
         ↓
NormalizedPosting
```

### 6.1 기업 규모 추정

소스가 기업 규모를 주지 않으면 사원수로 추정한다.

| 사원수 | 매핑 |
| --- | --- |
| 1 ~ 49 | `STARTUP` (설립 7년 이내) 또는 `SMALL` |
| 50 ~ 299 | `SMALL` |
| 300 ~ 999 | `MID` |
| 1000+ | `LARGE` |
| 공공기관 플래그 | `PUBLIC` |
| 외국계 플래그 | `FOREIGN` |

추정값에는 `companySizeInferred: true`가 붙고, 프론트에서 "추정" 표시를 한다.

## 7. 중복 제거

같은 공고가 여러 소스에 올라온다. 회사가 사람인·잡코리아·자사 페이지에 동시 게시하는 게 일반적이다.

**중복 키:**

```text
dedupeKey = sha256(
  normalizeCompany(companyName) + "|" +
  normalizeTitle(title) + "|" +
  (regionCode ?? "")
)

normalizeTitle:  소문자화 → 공백/구두점 정규화 → 괄호 안 제거 → 경력/고용형태 접미 제거
                 "백엔드 개발자 (신입/경력) [정규직]" → "백엔드 개발자"
```

같은 `dedupeKey`를 가진 공고 중 **소스 신뢰도 순으로 대표를 고른다.**

```text
official-api > ats-api > html-crawl
동순위면 postedAt이 최신인 것
```

나머지는 `duplicateOf`로 대표를 가리키고, 피드에는 대표만 노출한다. 단 피드 카드에는 "3개 사이트에 게시됨"을 표시해 사용자가 원하는 경로로 갈 수 있게 한다.

## 8. 스코어링

확정된 `SearchCriteria`의 `weights`를 반영해 0~100점을 계산한다.

| 구성 요소 | 기본 가중치 | 계산 |
| --- | --- | --- |
| `techMatch` | 30 | 일치한 `techStack` 수 / 요구 스택 수 |
| `roleMatch` | 30 | `roles` 완전 일치 100, 같은 `jobFamily` 내 인접 60, 그 외 0 |
| `regionMatch` | 20 | 희망 지역 일치 100, 인접 광역 60, 원격 가능 100 |
| `freshness` | 20 | 등록 D+0 100 → D+30 0 선형 감쇠 |

**감점 (가중치 무관):**

| 조건 | 감점 |
| --- | --- |
| `excludeKeywords` 1개 일치 | -25 (2개 이상이면 피드에서 제외) |
| `employmentTypes` 불일치 | -30 |
| `experienceLevel` 불일치 (신입 희망인데 경력 3년 이상 요구) | -40 |
| `companySizes` 불일치 | -20 |
| 마감 D-1 이내 | -10 |

**모든 공고에 매칭 근거를 함께 저장한다.** `job_feed_item.reasons`는 점수를 만든 요소를 사람이 읽을 수 있는 문장 배열로 담는다. 점수만 있고 근거가 없는 응답은 API 계약 위반이다 (Rules.md).

```json
{
  "score": 92,
  "reasons": [
    { "kind": "match",   "text": "기술 스택 3개 일치 (Java, Spring, MySQL)" },
    { "kind": "match",   "text": "희망 지역 일치 (서울 강남)" },
    { "kind": "match",   "text": "신입 채용 명시" },
    { "kind": "caution", "text": "제외 조건 '교대근무' 관련 언급이 없어 확인이 필요합니다" }
  ]
}
```

## 9. 수집 실행 모델

| 트리거 | 시점 | 범위 |
| --- | --- | --- |
| 세션 확정 | `POST /criteria/confirm` 직후 | 해당 조건에 맞는 쿼리만 |
| 정기 갱신 | 매일 06:00 KST | 최근 7일 내 활성 세션의 조건 합집합 |
| 수동 | `POST /api/v1/ingestion/runs` (관리자) | 지정한 소스·조건 |

세션 확정 시 수집은 **이미 DB에 있는 공고를 먼저 조회**하고, 부족하면(20건 미만) 그때 외부 호출을 한다. 매 세션마다 전 소스를 때리지 않는다.

### 9.1 만료 처리

정기 갱신에서 이전에 있던 공고가 소스 응답에 없으면 바로 지우지 않는다.

```text
1회 미발견  → missedCount += 1
2회 미발견  → status = "likely_closed", 피드 노출 중단
3회 미발견  → status = "closed"
closesAt 경과 → 즉시 status = "closed"
```

## 10. 실패 처리

| 상황 | 처리 |
| --- | --- |
| 소스 타임아웃 (15초) | 그 소스만 실패로 기록하고 나머지 결과로 진행 |
| 소스 429 | 지수 백오프 재시도 2회. 그래도 실패면 다음 실행까지 그 소스 스킵 |
| 소스 응답 스키마 불일치 | 해당 건만 스킵하고 `errors`에 기록. 전체 실패로 만들지 않음 |
| 전 소스 실패 | 피드를 만들지 않고 세션 `status: collection_failed`. 프론트가 재시도 버튼 노출 |
| robots.txt 조회 실패 | 그 도메인 스킵 (보수적) |

## 관련 문서

- [아키텍처 개요](overview.md)
- [데이터 모델](data-model.md)
- [PRD](../product/prd.md)
