# 업무별 Oracle 테이블 설계

상태: **구현 완료. 로컬 DB 적용 결과는 [변환 안내](migrate-store.md)를 봅니다.** 2026-12-04.

현재 ERP_DOCUMENTS의 업무 JSON을 개별 컬럼·상세 테이블로 분리합니다.
업무·상세 테이블 23개와 전환 관리 테이블 1개를 사용하고, 로그인용 ERP_ACCOUNTS는 기존 구조를 유지합니다.
참고용 [DDL](schema-relational.sql)과 [컬럼·키 전체 사전](schema-relational.md)을 함께 봅니다.
실행 DDL은 Flyway V3입니다. 참고용 SQL을 SQL Developer에서 중복 실행하지 않습니다.

## 1. 기본 결정

- 이관 원본은 **변환 시점의 ERP_DOCUMENTS 최신 스냅샷**입니다. 이미 이관한 JSON을 다시 넣어 사용자 수정분을 덮어쓰지 않습니다.
- 원본 ID·수정 시각·revision·금액·항목 순서를 보존합니다. 새 문서 ID는 만들지 않습니다.
- 업무 값은 명시적인 컬럼에 저장합니다. 공통 메타데이터 테이블에는 JSON 본문을 저장하지 않습니다.
- API 주소와 컬렉션별 JSON 형식은 유지하고 백엔드의 저장 구현을 바꿉니다. 권한·숨긴 금액 유지·409 충돌·커밋 후 SSE 알림을 그대로 적용합니다.
- Oracle 19c 이상에서 쓸 수 있는 DATE·NUMBER·CLOB·숫자 플래그를 사용합니다. 26ai 전용 BOOLEAN·JSON 자료형에 의존하지 않습니다.

### Oracle 자료형

| 용도                          | 자료형 / 처리                                                  |
| ----------------------------- | -------------------------------------------------------------- |
| 기존 문서 ID                  | VARCHAR2(128 CHAR), 원본 그대로                                |
| 공통 record_key               | VARCHAR2(170 CHAR), 컬렉션:id                                  |
| 이름 / 전화 / 주소            | VARCHAR2(200 / 50 / 1000 CHAR)                                 |
| 메모·긴 내용                  | CLOB 문자열. 업무 JSON 통째로 보관하는 용도가 아님             |
| 금액·단가·수량·일수·면적·비율 | NUMBER, Java BigDecimal. 고정 소수 자릿수로 반올림하지 않음    |
| 날짜만 있는 필드              | DATE, 시분초 0 제약. API는 YYYY-MM-DD                          |
| 시각                          | TIMESTAMP(9) WITH TIME ZONE, UTC 기준                          |
| 참/거짓                       | NUMBER(1,0), 0/1 CHECK. 원래 누락된 값은 별도 형태 정보로 보존 |
| 충돌 버전                     | NUMBER(19,0), 음수 금지                                        |

원본 견적 항목 386개 중 수량에 소수가 있는 항목이 있고 **단가에도 소수가 1건** 있습니다.
단가를 정수로 잘라서는 안 됩니다. 절사·VAT·계약금액 반영 규칙은 기존 calc.js 기준을 유지하고,
서버가 값을 조회·이관하면서 합계나 일지 요약을 임의로 재계산하지 않습니다.
정밀도나 길이를 넘는 값은 이관 전 오류로 보고하며 자르거나 반올림하지 않습니다.

자료형 근거: [Oracle Data Types](https://docs.oracle.com/en/database/oracle/oracle-database/26/sqlrf/Data-Types.html).

## 2. 관계와 테이블

```mermaid
erDiagram
    ERP_PROJECTS ||--o{ ERP_ESTIMATES : estimates
    ERP_ESTIMATES ||--o{ ERP_ESTIMATE_ITEMS : items
    ERP_PROJECTS ||--o{ ERP_COSTS : costs
    ERP_PROJECTS ||--o{ ERP_SCHEDULES : schedules
    ERP_PROJECTS ||--o{ ERP_PAYMENTS : payments
    ERP_PROJECTS ||--o{ ERP_DEFECTS : defects
    ERP_PROJECTS ||--o{ ERP_WORKLOGS : worklogs
    ERP_PROJECTS o|--o{ ERP_QUOTES : quotes
    ERP_QUOTES o|--o{ ERP_ESTIMATES : source
    ERP_DEFECTS o|--o| ERP_SCHEDULES : visit
    ERP_WORKLOGS ||--o{ ERP_WORKLOG_ITEMS : items
    ERP_WORKLOGS ||--o{ ERP_WORKLOG_PHOTOS : photos
    ERP_DEFECTS ||--o{ ERP_DEFECT_PHOTOS : photos
    ERP_PHOTOS ||--o{ ERP_WORKLOG_PHOTOS : reference
    ERP_PHOTOS ||--o{ ERP_DEFECT_PHOTOS : reference
```

| 구분                | 테이블                                              | 원본 JSON 기준 건수 / 역할                                       |
| ------------------- | --------------------------------------------------- | ---------------------------------------------------------------- |
| 공통 메타데이터     | ERP_RECORDS                                         | 224: ID·컬렉션·수정 시각·revision                                |
| 현장                | ERP_PROJECTS                                        | 13                                                               |
| 견적                | ERP_ESTIMATES / ERP_ESTIMATE_ITEMS                  | 5 / 386                                                          |
| 자동 견적           | ERP_QUOTES                                          | 5. 현장 미지정 1건은 project_id=NULL                             |
| 원가·발주           | ERP_COSTS                                           | 18                                                               |
| 공정                | ERP_SCHEDULES                                       | 134. 휴지통 2건 포함                                             |
| 수금                | ERP_PAYMENTS                                        | 5                                                                |
| 업체                | ERP_VENDORS                                         | 21                                                               |
| 하자                | ERP_DEFECTS                                         | 4                                                                |
| 작업일지            | ERP_WORKLOGS / ERP_WORKLOG_ITEMS                    | 9 / 10                                                           |
| 사진                | ERP_PHOTOS / ERP_WORKLOG_PHOTOS / ERP_DEFECT_PHOTOS | 메타데이터 4 / 참조 3 / 참조 1                                   |
| 구글 연결           | ERP_CALENDAR_LINKS                                  | 공정 132 + 수금 4 = 136                                          |
| 설정                | ERP_SETTINGS                                        | trades·holidays·features·calendar·roles의 공통 시각과 단일 값: 5 |
| 공종                | ERP_TRADES                                          | settings/trades.list: 22                                         |
| 공휴일              | ERP_HOLIDAYS                                        | settings/holidays.days: 45                                       |
| 기존 회원·권한 이력 | ERP_LEGACY_MEMBERS / ERP_LEGACY_ROLES               | 4 / 3. 새 로그인 계정·권한에 자동 적용하지 않음                  |
| 동기화 상태         | ERP_SYNCSTATE                                       | 1                                                                |
| 원본 형태 보존      | ERP_VALUE_SHAPES                                    | 누락·빈값·문자 숫자·시각 표기의 예외 정보만                      |
| 현재 로그인         | ERP_ACCOUNTS                                        | 이미 존재. 삭제·재생성·자동 매핑하지 않음                        |

각 루트 업무 테이블의 id는 기존 문서 ID이며 record_key는 ERP_RECORDS에 유일한 외래 키로 연결합니다.
CHECK로 record_key가 해당 컬렉션:id인지 확인합니다. 이 보조 관계는 업무 간 FK를 대체하지 않습니다.
현장-견적 등의 업무 관계는 project_id·estimate_id 등의 실제 외래 키로 연결합니다.

ERP_STORAGE_STATE는 전환 완료 여부·원본 해시·건수·시각과 변경 세대 번호를 보관합니다.
기존 기록이 있는 미완료 DB에서는 새 백엔드 시작을 거부하며 빈 신규 설치만 자동 활성화합니다.
현재 팀 규모에서는 이 행을 잠가 업무 저장·삭제를 직렬화하고, 현장/연결 기록을 한 트랜잭션으로 변경합니다.
전체 조회는 앞뒤 세대 번호를 비교해 중간 변경이 감지되면 다시 읽습니다.
전환 후 ERP_DOCUMENTS는 트리거로 INSERT/UPDATE/DELETE를 차단합니다.

기준 파일대로라면 업무 테이블 합계는 **1,058행 + 형태 보존 행**이며 전환 관리 테이블에 1행이 추가됩니다. 이는 공통 메타데이터,
중첩 항목·설정 목록·사진 참조를 분리한 결과이며 문서가 중복 이관된 것이 아닙니다.
실제 변환 검증 건수는 최신 DB 스냅샷에서 다시 산출합니다.

## 3. 관계별 저장·삭제 규칙

### 현장·견적·목록

- 현장이 필요한 기록은 NOT NULL FK를 사용합니다. 자동 견적만 현장 미지정을 허용합니다.
- 견적/일지 상세의 PK는 (부모 ID, position), position은 1부터 시작합니다. API 배열은 0부터 동일 순서로 복원합니다.
- 부모 저장 시 상세 교체·형태 정보·공통 revision 갱신을 한 트랜잭션으로 처리합니다. 상세만 따로 커밋하지 않습니다.
- FK의 자동 연쇄 삭제에 의존하지 않습니다. 현장 삭제 시 상세·사진 참조·캘린더 연결·업무 행·형태·공통 메타를 의존 역순으로 지웁니다.
- 현장 삭제와 기록 저장은 기존처럼 현장을 먼저 잠급니다. 현장 이동은 두 현장을 ID 순서로 잠그며 연결 기록도 같은 트랜잭션에서 처리합니다.
- 다른 현장의 견적이 참조하는 자동 견적을 삭제하려는 경우 자동 삭제하지 않고 409로 중단합니다. 원본의 예상하지 못한 공유 관계를 먼저 해소합니다.

### 공종·업체

현재 team·vendor·trade는 이름 기반 자유 입력이며 미등록 이름도 존재할 수 있습니다.
원본 이름은 trade_name·team_name·vendor_name에 보존합니다. 업체가 정확히 하나로 식별될 때만
보조 vendor_id를 연결하고, 미등록·중복 이름은 NULL로 둡니다. 이관 중 업체를 새로 만들거나 합치지 않습니다.
업체 이름에는 처음부터 UNIQUE를 강제하지 않습니다. 병합·개명·삭제는 화면의 업무 규칙에 따라
이름 스냅샷과 연결 ID를 함께 변경합니다. 업체 삭제 전 보조 FK를 해제하며 이름 보존/비우기는 기존 선택을 따릅니다.
공종 이름도 마스터 목록과 다른 과거 이름을 허용합니다. 명칭 변경 시 업체의 주 공종까지 바꿀지는 기존 미결정을 유지합니다.

### 하자 방문 공정

ERP_SCHEDULES.defect_id 하나를 연결 기준으로 삼고 UNIQUE로 하자당 공정 최대 1개를 보장합니다.
ERP_DEFECTS에는 schedule_id를 중복 저장하지 않고 API의 scheduleId를 역조회로 만듭니다.
원본 2개 연결은 양방향 일치가 확인됐습니다. 불일치·다중 연결이 있으면 변환을 중단합니다.
서버가 하자·공정 연결과 양쪽 형태·버전을 한 트랜잭션으로 갱신하도록 기존 여러 요청의 처리 흐름도 조정합니다.
공정 삭제 시 하자의 scheduleId 응답이 함께 사라지며, 하자 삭제 시 연결된 방문 공정도 업무 규칙대로 삭제합니다.
양쪽 project_id 일치는 업무 서비스가 트랜잭션 내 검증하며, 현장 이동도 연결 기록 전체를 함께 변경합니다.

### 사진·기존 사용자

ERP_PHOTOS는 바이너리가 아니라 ID·위치·크기·형식·존재 상태만 저장합니다.
현재 사진 4개는 파일이 제공되지 않아 storage_state=MISSING, storage_key=NULL로 생성합니다.
존재하는 것처럼 빈 이미지를 만들지 않습니다. 실제 파일을 받은 뒤 검증하고 LOCAL 또는 OBJECT로 바꿉니다.
사진 순서는 연결 테이블로 보존하며 공유 사진을 허용합니다. 기록 삭제는 참조만 지우고 파일 자동 삭제는 별도 보존 정책으로 남깁니다.

작업일지 author, 자동 견적 by/editBy, 기존 회원/역할은 원본 ID를 유지합니다.
이름이 같다는 이유로 실제 로그인 계정에 매핑하지 않습니다. 명시적으로 확인한 경우에만
author_account_id를 연결합니다. 기존 author_ref는 보존합니다.

### 설정·캘린더

설정의 list·days·map은 공종·공휴일·기존 역할 테이블에서 복원합니다.
calendar/features/holidays의 나머지 단일 값은 ERP_SETTINGS의 명시적 컬럼에 저장합니다.
설정 ID별로 허용 필드를 서비스에서 구분하며 다른 설정 종류의 값은 거부합니다.
gcal은 한 행당 공정 또는 수금 중 하나만 참조하는 CHECK와 소유자별 UNIQUE를 둡니다.
동기화 hash·eventId·calendarId·gUpdated·imported는 그대로 보존하며 변환 도중 외부 캘린더 API는 호출하지 않습니다.

## 4. 빈값·시각·자동 견적의 호환성

Oracle은 빈 문자열을 NULL로 취급합니다. 원본에는 필드 누락·명시적 null·빈 문자열·0이 모두 있어
컬럼만으로 원래 JSON 표현을 구분할 수 없습니다. [Oracle Nulls](https://docs.oracle.com/en/database/oracle/oracle-database/26/sqlrf/Nulls.html).

ERP_VALUE_SHAPES는 (record_key, JSON Pointer 경로)별로 다음 예외 표현만 보관합니다.

- MISSING: 원본에 키가 없음. 응답에서도 키를 생략.
- NULL: 명시적 JSON null.
- EMPTY: 빈 문자열. DB 숫자·날짜 컬럼은 NULL이지만 응답은 빈 문자열.
- EMPTY_OBJECT / EMPTY_ARRAY: 빈 객체·빈 배열. 해당 경로의 하위 업무 행 없이 원래 컨테이너를 복원.
- NUMBER_STRING: 숫자로 읽을 수 있는 문자열. 값은 숫자 컬럼, 원래 표기는 original_lexeme.
- NUMBER_DECIMAL: 원본 소수 숫자의 소수 자릿수 표기. 실제 숫자 값은 NUMBER 컬럼을 기준으로 복원.
- LEXEME: 날짜·시각의 원래 문자열 표기. 의미값은 DATE/TIMESTAMP, 표기는 original_lexeme.

정상적인 숫자·문자·boolean은 각 컬럼 매핑의 표준 JSON 자료형으로 복원합니다.
빈 객체 gcal 및 누락/null, 배열 자체의 누락/빈 배열도 부모 경로의 형태 정보로 구분합니다.
부모 경로가 MISSING·NULL·EMPTY_OBJECT·EMPTY_ARRAY이면 그 아래 상세 행과 형태 정보는 두지 않습니다.
상세 배열을 교체할 때 기존 items/ 경로 형태를 함께 교체하여 위치가 뒤섞이지 않게 합니다.
형태 정보에는 전체 본문이나 이름·연락처를 복사하지 않습니다. 알 수 없는 필드는 조용히 버리지 않고
변환을 중단해 명시적 컬럼·매핑을 추가합니다. 형식 길이 제한을 넘으면 원문을 자르지 않고 오류로 보고합니다.

공통 updatedAt은 TIMESTAMP와 원본 ISO 문자열을 함께 보관하고, 기존 문자열 비교와 revision 충돌 검사를 유지합니다.
캘린더 gUpdated·trashedAt 등은 시각 컬럼과 필요한 원문 형태를 이용해 복원합니다.
createdAt/savedAt epoch milliseconds는 자동 견적에서 NUMBER(19,0)로 그대로 보관합니다.

**자동 견적의 state/mp만 별도 취급합니다.** 원본은 state 문자열 4개와 mp 문자열 1개이고,
자동 견적 편집기 자체는 아직 이관되지 않았습니다. 표제·현장·작성자·금액은 ERP_QUOTES 컬럼으로 나누되
편집 원본 문자열만 state_text/template_text CLOB에 손실 없이 보관합니다.
이 문자열 내부까지 임의로 해석·정규화하지 않습니다. 자동 견적 화면을 이관할 때 별도 모델을 설계합니다.

## 5. 백엔드 전환과 검증

1. 백엔드 입력을 중지하고 ERP_DOCUMENTS·ERP_ACCOUNTS 현황을 백업합니다. 현재 작업 중인 로그인·SSE 변경은 유지합니다.
2. V1/V2는 수정하지 않습니다. 생성만 하는 신규 Flyway 버전으로 검토 DDL을 옮깁니다. 실제 번호는 구현 시 마지막 마이그레이션 다음 번호를 사용합니다.
3. 별도 변환 도구가 최신 스냅샷을 검사합니다. FK 누락·길이·정밀도·날짜·필드 누락 매핑·순환 연결을 점검하고, 하나라도 미해결이면 입력하지 않습니다.
4. 공통 레코드와 독립 부모, 업무 표제, 상세·사진·캘린더·형태 정보 순서로 채웁니다. 변환 도중 API·SSE·금액 재계산은 실행하지 않습니다.
5. 새 테이블에서 기존 컬렉션 JSON을 재구성해 원본과 전체 대조합니다. 기존 revision과 updatedAt도 일치해야 합니다.
6. 명시적 필드 매핑(RelationalSchema/Codec)과 JDBC 저장소·컬렉션 어댑터로 DocumentService의 공통 CLOB 저장을 대체합니다. 업무 저장은 Spring의 기존 트랜잭션에 참여하며, 로그인 계정은 JPA를 유지합니다. URI·성공/오류 응답은 유지합니다.
7. 권한, 숨긴 금액 유지, 동시 수정 409, 하자/공정 연결, 현장 삭제, 사진 순서, 금액 계산과 PDF·엑셀 결과를 검증한 뒤 새 저장 경로로 전환합니다.
8. ERP_DOCUMENTS는 삭제하지 않고 전환 스냅샷으로 보관합니다. 전환 후에는 새 테이블만 씁니다. 양쪽 동시 쓰기는 하지 않습니다.

회귀 테스트에는 실제 개인정보를 넣지 않습니다. 가짜 데이터로 소수 단가·음수 할인·NULL/빈값/누락·epoch시각·큰 자동 견적 문자열·다중 사진 순서·현장 미지정 견적을 검증합니다.
실제 원본은 로컬 검증에서만 사용하고 총액·건수·해시 중심으로 보고합니다.

롤백은 **신규 입력 재개 전** 백엔드를 이전 버전으로 되돌려 ERP_DOCUMENTS를 다시 읽는 방식입니다.
이전 방식으로 쓰기까지 재개하려면 백업 후 보관 트리거와 전환 상태를 별도 관리 절차로 해제해야 합니다. 자동 되돌리기 도구는 아직 없습니다.
전환 후 새 기록이 생긴 경우 옛 스냅샷으로 단순 복귀하지 않습니다. 먼저 쓰기를 중단하고 새 테이블을 백업한 뒤
변환 어댑터로 최신 컬렉션 JSON을 내보내 이전 저장 구조에 반영·검증하는 별도 복구 절차를 거칩니다.
사진 파일은 DB 백업과 별도로 보관합니다.
