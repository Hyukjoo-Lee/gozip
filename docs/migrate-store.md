# 업무 테이블 변환과 확인

2026-12-04 로컬 GOZIP_DEV 전환 완료. 최신 DB 원본 224건과 로그인 계정 1개를 백업하고,
업무·상세 테이블 23개와 관리 테이블 1개를 생성했습니다. 원본 문서·revision·수정 시각·중첩 항목을
새 테이블에서 복원해 전체 대조한 뒤 커밋했습니다. 계정은 바꾸지 않았습니다.

## SQL Developer에서 확인

기존 `GOZIP_DEV` 연결을 다시 열고 **Tables → 새로고침**을 누릅니다.
현장, 공정, 수금 등의 테이블을 열어 **Data** 탭에서 행을 볼 수 있습니다.

| 테이블                             |    건수 | 내용                                |
| ---------------------------------- | ------: | ----------------------------------- |
| ERP_PROJECTS                       |      13 | 현장                                |
| ERP_SCHEDULES                      |     134 | 공정, 휴지통 포함                   |
| ERP_ESTIMATES / ERP_ESTIMATE_ITEMS | 5 / 386 | 견적과 상세 항목                    |
| ERP_QUOTES                         |       5 | 자동 견적 원문과 표제               |
| ERP_COSTS / ERP_PAYMENTS           |  18 / 5 | 원가와 수금                         |
| ERP_VENDORS / ERP_DEFECTS          |  21 / 4 | 업체와 하자                         |
| ERP_WORKLOGS / ERP_WORKLOG_ITEMS   |  9 / 10 | 작업일지와 상세                     |
| ERP_CALENDAR_LINKS                 |     136 | 공정·수금의 캘린더 연결             |
| ERP_PHOTOS                         |       4 | 파일이 없는 기존 사진 참조(MISSING) |
| ERP_RECORDS                        |     224 | 기존 ID·수정 시각·버전              |
| ERP_VALUE_SHAPES                   |    1428 | 누락·빈값·문자 숫자 등 응답 형태    |
| ERP_STORAGE_STATE                  |       1 | ACTIVE 및 원본 해시·전환 시각       |

이는 전환 직후 건수이며 이후 입력·삭제에 따라 바뀝니다.
공종·공휴일·이전 사용자 역할·사진 연결도 별도 테이블에 보관합니다. 전체 목록은 [컬럼 사전](schema-relational.md)을 봅니다.

```sql
SELECT id, name, status FROM ERP_PROJECTS ORDER BY name;
SELECT estimate_id, position, name, qty, unit_price
FROM ERP_ESTIMATE_ITEMS ORDER BY estimate_id, position;
SELECT storage_state, source_count, converted_at
FROM ERP_STORAGE_STATE WHERE id = 1;
```

서버를 통해 저장해야 연결 정보·빈값 형태·버전·변경 알림도 함께 갱신됩니다.
SQL Developer는 조회·점검 용도로 사용합니다.

## 백업·보고서

전환 보고서는 `data-export/relational-1796374488874-6e4379c5.json`,
원본·로그인 계정 백업은 같은 이름의 `.json.backup.json`입니다.
백업에는 개인정보와 비밀번호 해시가 있으므로 git에 넣지 않습니다. POSIX에서는 파일 권한 600으로 생성합니다.
ERP_DOCUMENTS 224건도 전환 시점 스냅샷으로 그대로 보관하며, ACTIVE 이후 변경은 트리거가 차단합니다.
사진 파일은 이 백업에 포함되지 않으며 기존 사진 4개는 별도로 받아야 합니다.

## 다른 기존 DB에서 전환

명령은 macOS·Windows 공통이며 Java 21·Node.js 24·Oracle이 필요합니다.
이 도구는 로컬 FREEPDB1 / GOZIP_DEV 전용입니다. 운영 DB 전환 도구는 별도 준비가 필요합니다.

1. `node deploy/dev.mjs migrate-store`로 최신 DB의 필드·타입·길이·정밀도·연결을 검사합니다. DB는 바꾸지 않습니다.
2. 백엔드를 종료하고 Oracle은 켜 둡니다. SQL Developer 등 다른 연결에서도 기록을 수정하지 않습니다.
3. `node deploy/dev.mjs migrate-store --apply`로 원본·계정 백업 → Flyway → 트랜잭션 변환·전체 대조 → ACTIVE 표시를 진행합니다.
4. `node deploy/dev.mjs backend`로 서버를 시작하고 다시 로그인합니다. 서버 재시작 전의 로그인 세션은 만료됩니다.

이미 ACTIVE인 DB에는 재변환하지 않습니다. 새 PC의 빈 DB는 백엔드 최초 시작 때 자동 활성화합니다.
기존 DB가 PENDING이면 새 백엔드 시작을 거부합니다. 전환 이후 이전 `import-data` 입력은 차단합니다.
Windows로 현재 기록을 옮길 때는 기존 원본 JSON을 다시 넣는 대신, 전체 최신 DB와 사진·비밀 설정을 이전합니다.
Data Pump 이전·복구 절차와 Windows 실기기 검증은 후속 작업입니다.

## 실패·복구

입력·대조에 실패하면 새 업무 데이터와 ACTIVE 표시는 모두 롤백합니다. 원본 JSON 테이블은 변경하지 않습니다.
Oracle의 CREATE TABLE 등 DDL은 데이터 트랜잭션과 별도라 남을 수 있습니다. SQL 파일이나 Flyway 이력을 임의로 지우지 않습니다.
실패가 V3 DDL 중간에서 발생했다면 생성된 객체와 Flyway 상태를 먼저 점검해야 합니다.

새 입력을 재개하기 전에는 이전 백엔드로 되돌리고 보관 스냅샷을 읽는 방식으로 복구할 수 있습니다.
다만 이전 저장 방식으로 **쓰기까지** 재개하려면 백업 후 전환 상태·보관 트리거를 관리 절차로 해제해야 합니다.
현재 도구는 자동 되돌리기를 제공하지 않습니다.
새 입력이 생긴 뒤에는 오래된 ERP_DOCUMENTS로 돌아가면 새 기록이 사라집니다.
이때는 입력 중지 → 새 테이블 백업 → 어댑터로 최신 JSON 내보내기 → 이전 구조 반영·전체 대조가 필요합니다.
