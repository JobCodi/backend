# 조건 버전 되돌리기 API 설계

## 개요
사용자가 조건 변경 히스토리를 보고 이전 버전으로 되돌릴 수 있는 기능

## API 설계

### 1. 조건 버전 히스토리 조회
```
GET /sessions/:id/criteria/history
```

**응답:**
```json
{
  "versions": [
    {
      "version": 3,
      "createdAt": "2026-08-10T10:00:00Z",
      "estimatedCount": 15,
      "changes": {
        "techStack": { "added": ["Next.js"], "removed": [] },
        "experienceYears": { "from": 2, "to": 3 }
      }
    },
    {
      "version": 2,
      "createdAt": "2026-08-09T15:30:00Z",
      "estimatedCount": 23,
      "changes": {
        "roles": { "added": ["BACKEND"], "removed": [] }
      }
    },
    {
      "version": 1,
      "createdAt": "2026-08-09T10:00:00Z",
      "estimatedCount": 45,
      "changes": null
    }
  ]
}
```

### 2. 특정 버전으로 되돌리기
```
POST /sessions/:id/criteria/revert
Content-Type: application/json

{
  "targetVersion": 2
}
```

**동작:**
1. 대상 버전 존재 확인
2. 대상 버전의 payload로 새 버전 생성 (version N+1)
3. 변경 사항 기록 (sources.origin = "revert")
4. 재수집 상태 플래그 설정
5. 새 공고 수 반환

**응답:**
```json
{
  "version": 4,
  "revertedFrom": 3,
  "revertedTo": 2,
  "estimatedCount": 23,
  "requiresRecollection": true
}
```

## DB 스키마 변경
- `search_criteria_versions` 테이블은 이미 버전 관리 중
- 추가 필드 불필요 (기존 필드로 충분)

## 상태 전이
```
criteria_ready → collecting → criteria_ready (수집 완료)
                  ↓
           조건 변경 → criteria_ready (재수집 필요 플래그)
                  ↓
           재수집 → collecting
```

## 구현 우선순위
1. 백엔드: 히스토리 조회 API
2. 백엔드: 되돌리기 API
3. 프론트엔드: 버전 비교 UI
4. 프론트엔드: 되돌리기 버튼
5. 재수집 상태 표시
