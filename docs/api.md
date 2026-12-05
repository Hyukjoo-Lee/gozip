# 서버 저장 API (개발 단계)

2026-12-04 기준. 기본 경로는 `/api`, JSON 요청·응답을 사용합니다.
`/health`, `/auth/login`, `/auth/me`를 뺀 모든 API는 로그인한 사람만 씁니다(서버 세션 쿠키).
저장·삭제 요청에는 `XSRF-TOKEN` 쿠키 값을 `X-XSRF-TOKEN` 헤더로 보내야 합니다(없으면 403).

## 로그인 (2026-12-04)

| 요청 | 응답 |
|---|---|
| `GET /auth/me` | 로그인했으면 `{id, loginId, name, role}`, 아니면 401. CSRF 쿠키도 이때 받습니다 |
| `POST /auth/login` `{loginId, password}` | 내 정보. 틀리면 401, 5번 틀리면 5분 동안 429 |
| `POST /auth/logout` | 204 |
| `POST /auth/password` `{current, next}` | 내 비밀번호 바꾸기, 204 |
| `GET /accounts` | 계정 목록 (관리자) |
| `POST /accounts` `{loginId, name, role, password}` | 계정 만들기 (관리자) |
| `PUT /accounts/{id}` `{name?, role?, active?}` | 이름·역할·사용 중지 (관리자, 내 역할·내 계정 중지는 불가, 관리자 최소 1명) |
| `POST /accounts/{id}/password` `{password}` | 비밀번호 새로 정하기 (관리자) |

- 아이디: 영문 소문자·숫자·`.`·`_`·`-` 3~40자. 비밀번호: 8~72자, BCrypt 해시로만 저장(`erp_accounts`, Flyway V2).
- 세션은 계정 번호만 담고, 요청마다 계정을 다시 읽어 역할 변경·사용 중지를 바로 반영합니다. 세션은 2주 유지되며 서버를 다시 켜면 다시 로그인합니다.
- 첫 관리자: 계정이 하나도 없을 때 환경 변수 `GOZIP_ADMIN_LOGIN`(기본 admin)·`GOZIP_ADMIN_PASSWORD`로 만듭니다. `deploy/dev.mjs`는 `deploy/oracle/.env`의 값을 넘겨 줍니다.

## 권한 (화면 `lib/perm.js`, 서버 `auth/Perm.java`·`store/Access.java`가 같은 기준)

| 기록 | 저장·삭제에 필요한 권한 |
|---|---|
| projects | 저장 sites, 삭제 del(관리자) |
| estimates, payments, costs, quotes | moneyEdit |
| schedules, syncstate | sched |
| defects / worklogs / vendors | defect / log / vendors |
| settings | settings (settings/roles는 users) |
| members | users |

- 금액(money) 권한이 없는 '현장' 역할에는 estimates·payments·costs·quotes를 빈 목록으로 보내고, projects.contract·schedules.wage·defects.charge·defects.cost 칸을 빼고 보냅니다. 이 사람이 저장해도 빼고 보낸 칸은 서버 값이 그대로 남습니다.
- 사진 올리기는 무언가를 입력할 수 있는 역할만(보기 역할 불가), 사진 보기는 로그인한 사람 모두.

## 기록 저장

`{col}` 허용값: `projects`, `estimates`, `costs`, `schedules`, `payments`, `settings`,
`vendors`, `defects`, `worklogs`, `members`, `syncstate`, `quotes`.

| 요청 | 응답 |
|---|---|
| `GET /health` | 연결 상태 `{status:"ok", time:"..."}` |
| `GET /store` | 컬렉션별 배열을 담은 전체 기록. 최초 로딩·주기적 갱신에 사용 |
| `GET /{col}` | 해당 컬렉션 배열 |
| `GET /{col}/{id}` | 기록 객체. 없으면 404 |
| `PUT /{col}/{id}` | 생성 또는 수정 후 서버에 저장된 객체(200) |
| `DELETE /{col}/{id}?updatedAt=...` | 삭제 성공 시 204. 이미 없는 기록도 204 |

성공 응답은 프론트 저장 구조를 그대로 유지하며 별도 `data` 포장 없이 반환합니다.
기록 번호는 영문·숫자·밑줄·하이픈 1~128자입니다. 본문에 `id`가 있으면 주소와 같아야 합니다.
기록 크기는 UTF-8 JSON 기준 1MB까지이며 자동 견적 원본(약 95KB)도 보관할 수 있습니다.

### 생성·수정과 충돌

- 생성할 때 `updatedAt`을 보내지 않습니다. 서버가 현재 ISO 8601 시각을 넣습니다.
- 수정할 때 편집을 시작한 기록의 `updatedAt`을 그대로 보냅니다.
- 서버에 저장된 시각과 다르거나, 기존 기록 수정에 시각이 빠지면 409입니다.
- 삭제도 조회했던 `updatedAt`을 URL에 인코딩해서 보냅니다.
- 삭제된 기록을 이전 `updatedAt`으로 다시 저장하면 409입니다.
- JPA 버전 검사와 DB 잠금도 사용하여 거의 동시에 도착한 요청을 처리합니다.

`projects`는 현장명·단계·날짜 형식·착공/준공 순서를 검사합니다.
`startTbd=true`이면 착공일은 빈 문자열로 저장합니다. 금액 계산은 기존 프론트 계산을 유지합니다.
나머지 업무의 세부 입력 검증·업무별 일괄 처리는 후속 단계에서 추가합니다.

### 현장과 관련 기록

`estimates`, `costs`, `schedules`, `payments`, `defects`, `worklogs`, `quotes`는
존재하는 현장의 `projectId`가 필요합니다. 기존 화면처럼 다른 현장으로 옮길 수도 있습니다.
현장을 삭제하면 위 컬렉션에서 그 현장에 딸린 기록도 하나의 트랜잭션으로 함께 삭제합니다.
`trashed=true` 공정과 자동 견적 원본도 포함하며 업체·공통 설정·다른 현장 기록은 유지합니다.
사진 파일은 기록 삭제 시 자동으로 지우지 않습니다. 공유 여부와 보존 정책은 추후 정합니다.

## 실시간 반영 (2026-12-04)

| 요청 | 응답 |
|---|---|
| `GET /events` | SSE 연결(`text/event-stream`). 처음에 `ready`, 기록이 바뀔 때마다 `change` |

- `change` 내용: `{collection, id, op:"save"|"delete", updatedAt, projectId, by}`. 기록 내용은 담지 않습니다.
- 화면은 `save`면 `GET /{collection}/{id}`로 그 기록만 다시 읽고(이미 같은 `updatedAt`이면 건너뜀), `delete`면 지웁니다. 현장 삭제는 딸린 기록도 함께 지웁니다.
- 금액 권한이 없는 사람에게는 estimates·payments·costs·quotes 알림을 보내지 않습니다. 알림마다 계정을 다시 읽어 역할 변경·사용 중지를 반영합니다.
- 25초마다 빈 신호(ping), 30분마다 연결을 끊고 화면이 다시 붙습니다. 다시 붙을 때는 전체(`GET /store`)를 새로 읽습니다.
- 알림이 안 올 때를 대비해 화면은 1분마다, 창으로 돌아올 때도 전체를 새로 읽습니다.
- 운영 Nginx에서는 `/api/events`에 `proxy_buffering off;`와 긴 `proxy_read_timeout`이 필요합니다(배포 단계).

## 사진

| 요청 | 응답 |
|---|---|
| `POST /photos` | multipart의 `file` 한 개 → `{id:"..."}` |
| `GET /photos/{id}` | 원본 바이트와 이미지 Content-Type. 없으면 404 |

한 장 최대 20MB. JPEG·PNG·GIF·WebP 파일의 앞부분과 MIME 형식이 일치해야 합니다.
사용자가 준 파일 이름 대신 서버가 만든 UUID로 저장합니다.
서버 내부 임시 파일에 쓴 뒤 최종 위치로 옮기며, 조회 응답에 `nosniff`, `no-store`를 설정합니다.
휴대폰 사진 줄이기는 기존 `frontend/src/api/photos.js`가 담당합니다.
사진 보기는 로그인한 사람만, 올리기는 입력 권한이 있는 역할만 합니다.

## 오류

```json
{"code":"CONFLICT","message":"다른 사람이 먼저 고쳤습니다. 새로고침 후 다시 확인해 주세요."}
```

주요 상태: 400 입력 오류, 404 없음, 409 수정 충돌, 413 용량 초과, 415 사진 형식 오류,
500 서버 오류. 내부 예외·비밀 정보는 응답에 넣지 않습니다.

## 프론트 연결

- `VITE_STORE_MODE=server`로 연결하고, `local` 또는 미설정이면 브라우저 저장을 유지합니다.
- 최초 조회에 실패하면 입력 화면 대신 재시도 안내를 보여 줍니다.
- 저장이 성공한 뒤 서버 응답을 메모리에 반영하며 실패하면 기존 내용을 유지합니다.
- 폼 저장 실패 시 입력 창·임시 저장 내용을 남기고, 처리 중 중복 제출을 막습니다.
- 실시간 연결(`/events`)로 바뀐 기록만 받고, 1분 간격과 창 포커스 복귀 시 전체 기록을 갱신합니다. 저장과 겹친 조회 응답은 버립니다.
- 기록이 많아졌을 때 필요한 현장별 조회·페이지 나누기는 후속 단계입니다.
- 브라우저 기록·사진의 자동 이전과 서버 전체 교체 기능은 아직 없습니다.


## 업무별 테이블 저장 (2026-12-04)

주소와 컬렉션별 JSON 응답은 유지하며 실제 저장소는 업무별 컬럼·상세 테이블입니다.
지원하지 않는 필드나 잘못된 자료형·길이·숫자 정밀도는 400으로 거부하고 트랜잭션 전체를 되돌립니다.
소수 숫자는 BigDecimal로 읽으며 이관·조회 중 금액이나 일지 요약을 재계산하지 않습니다.

하자 저장 시 visitDate와 addSchedule이 있으면 방문 공정 생성·갱신·연결을 같은 트랜잭션에서 처리합니다.
공정의 defectId가 연결 기준이며 하자의 scheduleId는 역조회합니다. 연결 변경·현장 이동·공정 삭제로
하자 응답이 달라지면 하자의 updatedAt/revision도 함께 갱신하고 커밋 후 각 기록에 SSE 알림을 보냅니다.
하자 삭제는 연결 공정도 함께 삭제합니다. 화면에서 별도의 공정 생성·삭제 요청을 중복 전송하지 않습니다.

다른 현장의 견적서가 참조하는 자동 견적을 지우거나 그 현장을 삭제하면 409로 중단합니다.
파일이 없는 기존 사진 참조는 메타데이터만 MISSING으로 보존하며 사진 조회는 404입니다.
현재 저장 구조와 변환·복구 범위는 [업무 테이블 안내](migrate-store.md)를 봅니다.
