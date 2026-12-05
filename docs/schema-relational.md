# 업무별 Oracle 테이블 상세 사전

> 구현 기준(2026-12-04). 실제 실행은 Flyway V3와 변환 CLI를 사용합니다. 참고용 DDL은 [schema-relational.sql](schema-relational.sql)입니다.

업무 테이블 23개·전환 관리 테이블 1개와 기존 ERP_ACCOUNTS를 사용합니다. 공통 메타데이터는 ERP_RECORDS에 두고 업무 값은 각 테이블의 컬럼에 저장합니다.

공통 루트 id는 기존 값을 보존합니다. record_key는 컬렉션:id이며 ERP_RECORDS와 1:1 외래 키로 연결합니다. 날짜·시각·숫자의 빈값 복원 규칙은 [정규화 설계](erd-relational.md)를 따릅니다.

## ERP_RECORDS

공통 ID·수정 시각·충돌 버전. 업무 본문은 저장하지 않음.

기본 키: `record_key`

| 컬럼              | Oracle 자료형                          | 원본 필드 / 의미                       |
| ----------------- | -------------------------------------- | -------------------------------------- |
| `record_key`      | `VARCHAR2(170 CHAR) NOT NULL`          | collection:id                          |
| `collection_name` | `VARCHAR2(30 CHAR) NOT NULL`           | 기존 컬렉션                            |
| `record_id`       | `VARCHAR2(128 CHAR) NOT NULL`          | 기존 id                                |
| `updated_at`      | `TIMESTAMP(9) WITH TIME ZONE NOT NULL` | 수정 시각 UTC                          |
| `updated_at_iso`  | `VARCHAR2(40 CHAR) NOT NULL`           | API의 원래 ISO 문자열·낙관적 충돌 토큰 |
| `revision`        | `NUMBER(19,0) DEFAULT 0 NOT NULL`      | 낙관적 충돌 버전                       |

제약: `UNIQUE (collection_name, record_id)`; `CHECK (record_key = collection_name || ':' || record_id)`; `CHECK (revision >= 0)`

## ERP_PROJECTS

현장.

기본 키: `id` / 원본 컬렉션: `projects`

| 컬럼              | Oracle 자료형                 | 원본 필드 / 의미        |
| ----------------- | ----------------------------- | ----------------------- |
| `id`              | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key`      | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `name`            | `VARCHAR2(200 CHAR) NOT NULL` | name                    |
| `client_name`     | `VARCHAR2(200 CHAR)`          | client                  |
| `phone`           | `VARCHAR2(50 CHAR)`           | phone                   |
| `address`         | `VARCHAR2(1000 CHAR)`         | address                 |
| `area`            | `NUMBER`                      | area                    |
| `status`          | `VARCHAR2(20 CHAR) NOT NULL`  | status                  |
| `start_date`      | `DATE`                        | start                   |
| `end_date`        | `DATE`                        | end                     |
| `start_tbd`       | `NUMBER(1,0)`                 | startTbd                |
| `contract_amount` | `NUMBER`                      | contract                |
| `calendar_key`    | `VARCHAR2(200 CHAR)`          | calKey                  |
| `memo`            | `CLOB`                        | memo                    |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'projects:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `CHECK (start_date = TRUNC(start_date))`; `CHECK (end_date = TRUNC(end_date))`; `CHECK (start_tbd IN (0,1))`; `CHECK (status IN ('상담','견적','미계약','계약','시공중','완료','보류'))`; `CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)`

## ERP_VENDORS

업체. 이름·공종은 자유 입력 이력과 구분.

기본 키: `id` / 원본 컬렉션: `vendors`

| 컬럼           | Oracle 자료형                 | 원본 필드 / 의미          |
| -------------- | ----------------------------- | ------------------------- |
| `id`           | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID              |
| `record_key`   | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록   |
| `name`         | `VARCHAR2(200 CHAR) NOT NULL` | name                      |
| `trade_name`   | `VARCHAR2(200 CHAR)`          | trade                     |
| `phone`        | `VARCHAR2(50 CHAR)`           | phone                     |
| `owner_name`   | `VARCHAR2(200 CHAR)`          | owner                     |
| `account_memo` | `VARCHAR2(1000 CHAR)`         | account: 문자열 계좌 메모 |
| `memo`         | `CLOB`                        | memo                      |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'vendors:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`

## ERP_QUOTES

자동 견적 표제와 편집 원본.

기본 키: `id` / 원본 컬렉션: `quotes`

| 컬럼               | Oracle 자료형                 | 원본 필드 / 의미                      |
| ------------------ | ----------------------------- | ------------------------------------- |
| `id`               | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID                          |
| `record_key`       | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록               |
| `project_id`       | `VARCHAR2(128 CHAR)`          | projectId: 현장 미지정이면 NULL       |
| `name`             | `VARCHAR2(200 CHAR)`          | name                                  |
| `client_name`      | `VARCHAR2(200 CHAR)`          | client                                |
| `site_name`        | `VARCHAR2(200 CHAR)`          | site                                  |
| `apartment_name`   | `VARCHAR2(200 CHAR)`          | apt                                   |
| `area_py`          | `NUMBER`                      | py                                    |
| `bath_count`       | `NUMBER`                      | baths                                 |
| `estimate_type`    | `VARCHAR2(50 CHAR)`           | etype                                 |
| `quote_kind`       | `VARCHAR2(50 CHAR)`           | kind                                  |
| `direct_amount`    | `NUMBER`                      | direct                                |
| `grand_amount`     | `NUMBER`                      | grand                                 |
| `is_draft`         | `NUMBER(1,0)`                 | draft                                 |
| `created_at_ms`    | `NUMBER(19,0)`                | createdAt: 원본 epoch milliseconds    |
| `saved_at_ms`      | `NUMBER(19,0)`                | savedAt: 원본 epoch milliseconds      |
| `author_legacy_id` | `VARCHAR2(128 CHAR)`          | by: 기존 작성자 ID                    |
| `editor_legacy_id` | `VARCHAR2(128 CHAR)`          | editBy: 기존 수정자 ID                |
| `state_text`       | `CLOB`                        | state: 자동 견적 편집기 문자열 그대로 |
| `template_text`    | `CLOB`                        | mp: 별도 원본 문자열 그대로           |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'quotes:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `CHECK (is_draft IN (0,1))`

## ERP_ESTIMATES

견적서 표제.

기본 키: `id` / 원본 컬렉션: `estimates`

| 컬럼                 | Oracle 자료형                 | 원본 필드 / 의미        |
| -------------------- | ----------------------------- | ----------------------- |
| `id`                 | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key`         | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `project_id`         | `VARCHAR2(128 CHAR) NOT NULL` | projectId               |
| `title`              | `VARCHAR2(200 CHAR)`          | title                   |
| `estimate_date`      | `DATE`                        | date                    |
| `status`             | `VARCHAR2(20 CHAR)`           | status                  |
| `margin_rate`        | `NUMBER`                      | marginRate              |
| `vat_enabled`        | `NUMBER(1,0)`                 | vat                     |
| `round_down`         | `NUMBER(1,0)`                 | roundDown               |
| `round_unit`         | `NUMBER`                      | roundUnit               |
| `quote_id`           | `VARCHAR2(128 CHAR)`          | quoteId                 |
| `estimate_type`      | `VARCHAR2(50 CHAR)`           | etype                   |
| `quote_grand_amount` | `NUMBER`                      | quoteGrand              |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'estimates:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `FOREIGN KEY (quote_id) REFERENCES ERP_QUOTES(id)`; `CHECK (estimate_date = TRUNC(estimate_date))`; `CHECK (vat_enabled IN (0,1))`; `CHECK (round_down IN (0,1))`

## ERP_ESTIMATE_ITEMS

견적 항목. 부모+순서로 식별.

기본 키: `estimate_id, position`

| 컬럼          | Oracle 자료형                 | 원본 필드 / 의미      |
| ------------- | ----------------------------- | --------------------- |
| `estimate_id` | `VARCHAR2(128 CHAR) NOT NULL` | 견적서                |
| `position`    | `NUMBER(10,0) NOT NULL`       | items 배열 위치 + 1   |
| `trade_name`  | `VARCHAR2(200 CHAR)`          | trade                 |
| `name`        | `VARCHAR2(500 CHAR)`          | name                  |
| `spec`        | `VARCHAR2(1000 CHAR)`         | spec                  |
| `unit`        | `VARCHAR2(50 CHAR)`           | unit                  |
| `qty`         | `NUMBER`                      | qty: 소수·음수 허용   |
| `unit_price`  | `NUMBER`                      | price: 소수·음수 허용 |

제약: `FOREIGN KEY (estimate_id) REFERENCES ERP_ESTIMATES(id)`; `CHECK (position >= 1)`

## ERP_COSTS

원가·발주.

기본 키: `id` / 원본 컬렉션: `costs`

| 컬럼          | Oracle 자료형                 | 원본 필드 / 의미                             |
| ------------- | ----------------------------- | -------------------------------------------- |
| `id`          | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID                                 |
| `record_key`  | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록                      |
| `project_id`  | `VARCHAR2(128 CHAR) NOT NULL` | projectId                                    |
| `cost_date`   | `DATE`                        | date                                         |
| `trade_name`  | `VARCHAR2(200 CHAR)`          | trade                                        |
| `cost_type`   | `VARCHAR2(20 CHAR)`           | type                                         |
| `status`      | `VARCHAR2(20 CHAR)`           | status                                       |
| `item`        | `VARCHAR2(500 CHAR)`          | item                                         |
| `vendor_name` | `VARCHAR2(200 CHAR)`          | vendor: 입력한 이름 보존                     |
| `vendor_id`   | `VARCHAR2(128 CHAR)`          | 해당 이름의 업체가 유일하게 식별될 때만 연결 |
| `amount`      | `NUMBER`                      | amount                                       |
| `memo`        | `CLOB`                        | memo                                         |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'costs:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `FOREIGN KEY (vendor_id) REFERENCES ERP_VENDORS(id)`; `CHECK (cost_date = TRUNC(cost_date))`

## ERP_DEFECTS

하자. scheduleId는 공정의 defect_id에서 조회.

기본 키: `id` / 원본 컬렉션: `defects`

| 컬럼            | Oracle 자료형                 | 원본 필드 / 의미        |
| --------------- | ----------------------------- | ----------------------- |
| `id`            | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key`    | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `project_id`    | `VARCHAR2(128 CHAR) NOT NULL` | projectId               |
| `reported_date` | `DATE`                        | date                    |
| `status`        | `VARCHAR2(20 CHAR)`           | status                  |
| `reporter`      | `VARCHAR2(200 CHAR)`          | reporter                |
| `phone`         | `VARCHAR2(50 CHAR)`           | phone                   |
| `location`      | `VARCHAR2(200 CHAR)`          | location                |
| `trade_name`    | `VARCHAR2(200 CHAR)`          | trade                   |
| `content`       | `CLOB`                        | content                 |
| `team_name`     | `VARCHAR2(200 CHAR)`          | team                    |
| `visit_date`    | `DATE`                        | visitDate               |
| `charge_type`   | `VARCHAR2(30 CHAR)`           | charge                  |
| `cost_amount`   | `NUMBER`                      | cost                    |
| `done_date`     | `DATE`                        | doneDate                |
| `add_schedule`  | `NUMBER(1,0)`                 | addSchedule             |
| `memo`          | `CLOB`                        | memo                    |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'defects:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `CHECK (reported_date = TRUNC(reported_date))`; `CHECK (visit_date = TRUNC(visit_date))`; `CHECK (done_date = TRUNC(done_date))`; `CHECK (add_schedule IN (0,1))`

## ERP_SCHEDULES

공정. 휴지통도 같은 테이블.

기본 키: `id` / 원본 컬렉션: `schedules`

| 컬럼         | Oracle 자료형                 | 원본 필드 / 의미                   |
| ------------ | ----------------------------- | ---------------------------------- |
| `id`         | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID                       |
| `record_key` | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록            |
| `project_id` | `VARCHAR2(128 CHAR) NOT NULL` | projectId                          |
| `trade_name` | `VARCHAR2(200 CHAR)`          | trade                              |
| `team_name`  | `VARCHAR2(200 CHAR)`          | team: 등록되지 않은 팀도 허용      |
| `vendor_id`  | `VARCHAR2(128 CHAR)`          | 유일하게 식별되는 등록 업체만 연결 |
| `start_date` | `DATE`                        | start                              |
| `end_date`   | `DATE`                        | end                                |
| `workers`    | `NUMBER`                      | workers                            |
| `wage`       | `NUMBER`                      | wage                               |
| `work_days`  | `NUMBER`                      | days                               |
| `memo`       | `CLOB`                        | memo                               |
| `sort_order` | `NUMBER(10,0)`                | order                              |
| `defect_id`  | `VARCHAR2(128 CHAR)`          | defectId: 연결의 단일 기준         |
| `trashed`    | `NUMBER(1,0)`                 | trashed                            |
| `trashed_at` | `TIMESTAMP(9) WITH TIME ZONE` | trashedAt                          |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'schedules:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `FOREIGN KEY (vendor_id) REFERENCES ERP_VENDORS(id)`; `FOREIGN KEY (defect_id) REFERENCES ERP_DEFECTS(id)`; `UNIQUE (defect_id)`; `CHECK (start_date = TRUNC(start_date))`; `CHECK (end_date = TRUNC(end_date))`; `CHECK (trashed IN (0,1))`; `CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)`

## ERP_PAYMENTS

수금.

기본 키: `id` / 원본 컬렉션: `payments`

| 컬럼         | Oracle 자료형                 | 원본 필드 / 의미        |
| ------------ | ----------------------------- | ----------------------- |
| `id`         | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key` | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `project_id` | `VARCHAR2(128 CHAR) NOT NULL` | projectId               |
| `stage_name` | `VARCHAR2(50 CHAR)`           | stage                   |
| `amount`     | `NUMBER`                      | amount                  |
| `due_date`   | `DATE`                        | due                     |
| `paid`       | `NUMBER(1,0)`                 | paid                    |
| `paid_date`  | `DATE`                        | paidDate                |
| `memo`       | `CLOB`                        | memo                    |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'payments:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `CHECK (due_date = TRUNC(due_date))`; `CHECK (paid IN (0,1))`; `CHECK (paid_date = TRUNC(paid_date))`

## ERP_WORKLOGS

작업일지.

기본 키: `id` / 원본 컬렉션: `worklogs`

| 컬럼                | Oracle 자료형                 | 원본 필드 / 의미                        |
| ------------------- | ----------------------------- | --------------------------------------- |
| `id`                | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID                            |
| `record_key`        | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록                 |
| `project_id`        | `VARCHAR2(128 CHAR) NOT NULL` | projectId                               |
| `work_date`         | `DATE`                        | date                                    |
| `weather`           | `VARCHAR2(50 CHAR)`           | weather                                 |
| `work_text`         | `CLOB`                        | work                                    |
| `issue_text`        | `CLOB`                        | issue                                   |
| `workers`           | `NUMBER`                      | workers: 원본 요약값 보존               |
| `crew_text`         | `VARCHAR2(1000 CHAR)`         | crew: 원본 요약값 보존                  |
| `author_ref`        | `VARCHAR2(128 CHAR)`          | author: 원본 ID, 신규는 실제 계정 ID    |
| `author_account_id` | `VARCHAR2(36 CHAR)`           | 현재 로그인 계정으로 확인된 경우만 연결 |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'worklogs:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `FOREIGN KEY (project_id) REFERENCES ERP_PROJECTS(id)`; `FOREIGN KEY (author_account_id) REFERENCES ERP_ACCOUNTS(account_id)`; `CHECK (work_date = TRUNC(work_date))`

## ERP_WORKLOG_ITEMS

작업일지 공종별 내역.

기본 키: `worklog_id, position`

| 컬럼         | Oracle 자료형                 | 원본 필드 / 의미    |
| ------------ | ----------------------------- | ------------------- |
| `worklog_id` | `VARCHAR2(128 CHAR) NOT NULL` | 작업일지            |
| `position`   | `NUMBER(10,0) NOT NULL`       | items 배열 위치 + 1 |
| `trade_name` | `VARCHAR2(200 CHAR)`          | trade               |
| `team_name`  | `VARCHAR2(200 CHAR)`          | team                |
| `workers`    | `NUMBER`                      | workers             |
| `work_text`  | `CLOB`                        | work                |

제약: `FOREIGN KEY (worklog_id) REFERENCES ERP_WORKLOGS(id)`; `CHECK (position >= 1)`

## ERP_PHOTOS

사진 메타데이터. 바이너리는 디스크/오브젝트 저장소.

기본 키: `id`

| 컬럼            | Oracle 자료형                 | 원본 필드 / 의미            |
| --------------- | ----------------------------- | --------------------------- |
| `id`            | `VARCHAR2(256 CHAR) NOT NULL` | 기존 사진 ID 또는 신규 UUID |
| `storage_state` | `VARCHAR2(20 CHAR) NOT NULL`  | MISSING / LOCAL / OBJECT    |
| `storage_key`   | `VARCHAR2(1000 CHAR)`         | 파일 또는 object key        |
| `content_type`  | `VARCHAR2(100 CHAR)`          | MIME                        |
| `byte_size`     | `NUMBER(19,0)`                | 파일 크기                   |
| `sha256`        | `VARCHAR2(64 CHAR)`           | 실제 파일 해시              |
| `uploaded_at`   | `TIMESTAMP(9) WITH TIME ZONE` | 확인 가능한 업로드 시각     |

제약: `CHECK (storage_state IN ('MISSING','LOCAL','OBJECT'))`

## ERP_WORKLOG_PHOTOS

사진 참조와 표시 순서.

기본 키: `worklog_id, position`

| 컬럼         | Oracle 자료형                 | 원본 필드 / 의미     |
| ------------ | ----------------------------- | -------------------- |
| `worklog_id` | `VARCHAR2(128 CHAR) NOT NULL` | 소유 기록            |
| `position`   | `NUMBER(10,0) NOT NULL`       | photos 배열 위치 + 1 |
| `photo_id`   | `VARCHAR2(256 CHAR) NOT NULL` | 사진                 |

제약: `FOREIGN KEY (worklog_id) REFERENCES ERP_WORKLOGS(id)`; `FOREIGN KEY (photo_id) REFERENCES ERP_PHOTOS(id)`; `CHECK (position >= 1)`

## ERP_DEFECT_PHOTOS

사진 참조와 표시 순서.

기본 키: `defect_id, position`

| 컬럼        | Oracle 자료형                 | 원본 필드 / 의미     |
| ----------- | ----------------------------- | -------------------- |
| `defect_id` | `VARCHAR2(128 CHAR) NOT NULL` | 소유 기록            |
| `position`  | `NUMBER(10,0) NOT NULL`       | photos 배열 위치 + 1 |
| `photo_id`  | `VARCHAR2(256 CHAR) NOT NULL` | 사진                 |

제약: `FOREIGN KEY (defect_id) REFERENCES ERP_DEFECTS(id)`; `FOREIGN KEY (photo_id) REFERENCES ERP_PHOTOS(id)`; `CHECK (position >= 1)`

## ERP_SETTINGS

설정 문서별 공통·단일값. 배열·맵은 하위 테이블.

기본 키: `id` / 원본 컬렉션: `settings`

| 컬럼             | Oracle 자료형                 | 원본 필드 / 의미        |
| ---------------- | ----------------------------- | ----------------------- |
| `id`             | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key`     | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `calendar_id`    | `VARCHAR2(512 CHAR)`          | calendarId              |
| `calendar_name`  | `VARCHAR2(200 CHAR)`          | calendarName            |
| `auto_sync`      | `NUMBER(1,0)`                 | auto                    |
| `sync_schedules` | `NUMBER(1,0)`                 | schedules               |
| `sync_payments`  | `NUMBER(1,0)`                 | payments                |
| `last_sync_at`   | `TIMESTAMP(9) WITH TIME ZONE` | lastSync                |
| `use_labor`      | `NUMBER(1,0)`                 | useLabor                |
| `holiday_source` | `VARCHAR2(1000 CHAR)`         | source                  |
| `fetched_date`   | `DATE`                        | fetchedAt               |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'settings:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `CHECK (auto_sync IN (0,1))`; `CHECK (sync_schedules IN (0,1))`; `CHECK (sync_payments IN (0,1))`; `CHECK (use_labor IN (0,1))`; `CHECK (fetched_date = TRUNC(fetched_date))`

## ERP_TRADES

공종 목록.

기본 키: `settings_id, position`

| 컬럼          | Oracle 자료형                 | 원본 필드 / 의미   |
| ------------- | ----------------------------- | ------------------ |
| `settings_id` | `VARCHAR2(128 CHAR) NOT NULL` | trades 설정        |
| `position`    | `NUMBER(10,0) NOT NULL`       | list 배열 위치 + 1 |
| `name`        | `VARCHAR2(200 CHAR) NOT NULL` | 공종명             |

제약: `FOREIGN KEY (settings_id) REFERENCES ERP_SETTINGS(id)`; `UNIQUE (settings_id, name)`; `CHECK (position >= 1)`

## ERP_HOLIDAYS

공휴일 날짜별 이름.

기본 키: `settings_id, holiday_date`

| 컬럼           | Oracle 자료형                 | 원본 필드 / 의미        |
| -------------- | ----------------------------- | ----------------------- |
| `settings_id`  | `VARCHAR2(128 CHAR) NOT NULL` | holidays 설정           |
| `holiday_date` | `DATE NOT NULL`               | days 맵의 YYYY-MM-DD 키 |
| `name`         | `VARCHAR2(200 CHAR) NOT NULL` | 공휴일명                |

제약: `FOREIGN KEY (settings_id) REFERENCES ERP_SETTINGS(id)`; `CHECK (holiday_date = TRUNC(holiday_date))`

## ERP_LEGACY_MEMBERS

기존 사용자 이력. 로그인 계정을 생성하지 않음.

기본 키: `id` / 원본 컬렉션: `members`

| 컬럼         | Oracle 자료형                 | 원본 필드 / 의미        |
| ------------ | ----------------------------- | ----------------------- |
| `id`         | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key` | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `first_seen` | `DATE`                        | firstSeen               |
| `last_seen`  | `DATE`                        | lastSeen                |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'members:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `CHECK (first_seen = TRUNC(first_seen))`; `CHECK (last_seen = TRUNC(last_seen))`

## ERP_LEGACY_ROLES

기존 역할 맵. 실제 계정 권한에 적용하지 않음.

기본 키: `settings_id, legacy_member_id`

| 컬럼               | Oracle 자료형                 | 원본 필드 / 의미 |
| ------------------ | ----------------------------- | ---------------- |
| `settings_id`      | `VARCHAR2(128 CHAR) NOT NULL` | roles 설정       |
| `legacy_member_id` | `VARCHAR2(128 CHAR) NOT NULL` | map 키           |
| `role_name`        | `VARCHAR2(20 CHAR) NOT NULL`  | 원본 역할        |

제약: `FOREIGN KEY (settings_id) REFERENCES ERP_SETTINGS(id)`

## ERP_SYNCSTATE

동기화 상태.

기본 키: `id` / 원본 컬렉션: `syncstate`

| 컬럼           | Oracle 자료형                 | 원본 필드 / 의미        |
| -------------- | ----------------------------- | ----------------------- |
| `id`           | `VARCHAR2(128 CHAR) NOT NULL` | 기존 기록 ID            |
| `record_key`   | `VARCHAR2(170 CHAR) NOT NULL` | ERP_RECORDS의 동일 기록 |
| `last_sync_at` | `TIMESTAMP(9) WITH TIME ZONE` | lastSync                |

제약: `UNIQUE (record_key)`; `CHECK (record_key = 'syncstate:' || id)`; `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`

## ERP_CALENDAR_LINKS

공정/수금의 gcal 객체. 한 행은 하나의 소유자만 가짐.

기본 키: `id`

| 컬럼                | Oracle 자료형                 | 원본 필드 / 의미 |
| ------------------- | ----------------------------- | ---------------- |
| `id`                | `VARCHAR2(36 CHAR) NOT NULL`  | 새 UUID          |
| `schedule_id`       | `VARCHAR2(128 CHAR)`          | 공정 소유자      |
| `payment_id`        | `VARCHAR2(128 CHAR)`          | 수금 소유자      |
| `event_id`          | `VARCHAR2(512 CHAR)`          | eventId          |
| `calendar_id`       | `VARCHAR2(512 CHAR)`          | calendarId       |
| `content_hash`      | `CLOB`                        | hash             |
| `google_updated_at` | `TIMESTAMP(9) WITH TIME ZONE` | gUpdated         |
| `imported`          | `NUMBER(1,0)`                 | imported         |

제약: `FOREIGN KEY (schedule_id) REFERENCES ERP_SCHEDULES(id)`; `UNIQUE (schedule_id)`; `FOREIGN KEY (payment_id) REFERENCES ERP_PAYMENTS(id)`; `UNIQUE (payment_id)`; `CHECK ((schedule_id IS NOT NULL AND payment_id IS NULL) OR (schedule_id IS NULL AND payment_id IS NOT NULL))`; `CHECK (imported IN (0,1))`

## ERP_VALUE_SHAPES

API의 누락·빈값·문자 숫자·날짜 원문 표현 복원용.

기본 키: `record_key, json_path`

| 컬럼              | Oracle 자료형                 | 원본 필드 / 의미                                                                              |
| ----------------- | ----------------------------- | --------------------------------------------------------------------------------------------- |
| `record_key`      | `VARCHAR2(170 CHAR) NOT NULL` | 루트 기록                                                                                     |
| `json_path`       | `VARCHAR2(512 CHAR) NOT NULL` | JSON Pointer. 배열은 0부터                                                                    |
| `value_kind`      | `VARCHAR2(30 CHAR) NOT NULL`  | MISSING / NULL / EMPTY / EMPTY_OBJECT / EMPTY_ARRAY / NUMBER_STRING / NUMBER_DECIMAL / LEXEME |
| `original_lexeme` | `VARCHAR2(256 CHAR)`          | 숫자 문자열·시각 표기만 보존. 업무 본문을 넣지 않음                                           |

제약: `FOREIGN KEY (record_key) REFERENCES ERP_RECORDS(record_key)`; `CHECK (value_kind IN ('MISSING','NULL','EMPTY','EMPTY_OBJECT','EMPTY_ARRAY','NUMBER_STRING','NUMBER_DECIMAL','LEXEME'))`

## ERP_STORAGE_STATE

전환 상태와 묶음 조회의 일관성을 관리하는 단일 행입니다.

| 컬럼            | Oracle 자료형                     | 의미                           |
| --------------- | --------------------------------- | ------------------------------ |
| `id`            | `NUMBER(1,0) NOT NULL`            | PK, CHECK(id=1)                |
| `storage_state` | `VARCHAR2(10 CHAR) NOT NULL`      | PENDING / ACTIVE               |
| `generation`    | `NUMBER(19,0) DEFAULT 0 NOT NULL` | 업무 변경 트랜잭션과 함께 증가 |
| `source_sha256` | `VARCHAR2(64 CHAR)`               | 대조 완료한 최신 원본의 해시   |
| `source_count`  | `NUMBER(19,0)`                    | 원본 문서 수                   |
| `converted_at`  | `TIMESTAMP(9) WITH TIME ZONE`     | 전환 완료 시각                 |

로그인 계정은 기존 ERP_ACCOUNTS에 유지합니다. ERP_DOCUMENTS는 이전 스냅샷이며 ACTIVE 이후 트리거가 변경을 차단합니다.
