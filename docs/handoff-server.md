# 서버 작업 이어받기 안내 (프론트 이관 끝, 백엔드 시작 전)

> **H2 정리:** H2 의존성·실행 프로필·테스트를 제거하고 개발·DB 테스트를 Oracle로 통일했습니다. 실제 데이터는 추후 제공받는 JSON을 확인한 뒤 INSERT합니다. 아래 H2 내용은 당시 작업 이력입니다.

> **Oracle 후속 작업(2026-12-04):** 개발 DB를 Oracle로 연결했습니다. 루트 `node deploy/dev.mjs backend`로 Oracle 준비 후 서버를 실행하며, 포트 1522·GOZIP_DEV 계정·Flyway V1·CLOB을 사용합니다. Oracle 통합 테스트는 전용 GOZIP_TEST 계정으로 분리했습니다. 실행과 Windows 이전은 `README.md`, `docs/oracle.md`를 보세요. 아래는 이전 시점의 기록입니다.

> 2026-12-04 기준. 다른 도구(Codex 등)로 이어서 작업할 때 이 파일부터 읽으세요.
> 프로젝트 규칙은 루트 `CLAUDE.md`에 있습니다(한국어로 답하기, "반영"·"업데이트"·"켜기"·"끄기" 뜻, 비밀 정보 다루는 법). 꼭 같이 읽으세요.

> **후속 진행(2026-12-04):** 아래 내용은 서버 작업 착수 전 기록입니다. 이후 개발용 H2/JPA 저장 API, 프론트 서버 모드, 현장 일괄 삭제·동시 수정 방지, 디스크 사진 API, 15초 갱신을 구현하고 테스트·빌드·재시작 유지 검증을 마쳤습니다. 현재 상태는 `docs/TODO.md`, 실행 방법은 루트 `README.md`, API는 `docs/api.md`를 보세요. 다음 단계는 로그인·서버 권한 검사와 업무별 일괄 처리입니다. 운영 DB·배포·기존 데이터 이전은 아직입니다.

## 1. 지금 상태 한눈에

- **프론트엔드(React 19 + Vite):** `interior-erp.html`의 화면을 0~6단계로 모두 옮겼습니다. 원본과 나란히 띄워 화면 글자, 저장 결과, PDF 그림까지 같은지 비교했습니다.
  - 커밋: 0단계 7b223c5 → 2단계 5c2de5a → 3단계 e841231 → 4단계 57624d5 → 5단계 f79fa3a → 6단계 f78af68
- **데이터는 아직 브라우저에만 저장됩니다.**
  - 기록: localStorage `interior-erp-local-v1`(원본과 같은 이름, 같은 모양)
  - 사진: IndexedDB `gozip-photos`
- **백엔드(Spring Boot):** 뼈대만 있습니다. `GET /api/health` 하나뿐입니다.
  - `backend/build.gradle`: Spring Boot 4.2.0, Java 21 toolchain, `spring-boot-starter-webmvc`만 있음
  - `application.properties`: 포트 8080뿐 (CLAUDE.md 약속은 `application.yml` + dev/prod 분리)
  - 이 맥북의 `java -version`은 17입니다. 21이 필요합니다(Windows PC는 따로 확인).
- **남은 일(모두 서버 필요):** DB·저장 API, 사진 업로드, 로그인·권한, 구글 캘린더, 자동 견적, 기존 데이터 옮기기, 배포.

## 2. 프론트가 서버와 만나는 곳 (여기만 바꾸면 화면은 그대로)

| 파일 | 지금 | 서버 연결 후 |
|---|---|---|
| `frontend/src/api/store.js` | `MODE = "local"`. 시작할 때 localStorage를 통째로 읽어 메모리(`S`)에 두고, `save(col,obj)`·`remove(col,id)`·`replaceAll(data)`가 바꿔 끼운 뒤 저장 | `load`/`save`/`remove`가 `client.js`로 API를 부르게 바꿈. 화면은 `useStore()`·`getState()`·`byId()`만 쓰므로 고칠 필요 없음 |
| `frontend/src/api/client.js` | `api.get/post/put/delete` (fetch, `credentials: "include"`, 기본 주소 `/api`) | 그대로 사용 |
| `frontend/src/api/photos.js` | IndexedDB 저장. `MODE==='server'`일 때 쓸 코드가 **이미 있음**: `POST /api/photos`(multipart `file`) → `{id}`, 화면 주소 `/api/photos/<id>`. 401·413·415 처리 | 백엔드에 이 두 API만 만들면 됨 |
| `frontend/src/lib/perm.js` | 모두 '관리자'로 봄. `myId()`는 null. 개발 모드에선 localStorage `gozip-dev-role`로 역할 바꿔 보기 | 로그인한 사람의 id·역할을 서버에서 받아 `myId()`·`myRole()`이 돌려주게 |
| `frontend/vite.config.js` | `/api/*`를 8080으로 넘김 | 그대로 |

알아 둘 점:
- `save()`는 `updatedAt`을 새 ISO 시각으로 넣고, 성공하면 id, 실패하면 null을 돌려줍니다. 서버에서도 같은 약속을 지키면 화면 코드가 그대로 돕니다.
- 공정(`schedules`) 중 `trashed`인 것은 메모리에서 `S.trash`로 따로 둡니다(`splitTrash`). 서버에서는 그냥 `trashed` 필드로 저장하면 됩니다.
- 지금은 다른 탭에서 저장하면 `storage` 이벤트로 바로 반영됩니다. 서버로 바꾸면 여러 사람이 같이 보므로 SSE/웹소켓이나 주기적 새로고침이 필요합니다(CLAUDE.md 1번).
- 저장 호출 위치는 `frontend/src/actions/`에 모여 있습니다.

## 3. 컬렉션 (DB 테이블 설계 기준)

`frontend/src/lib/constants.js`의 `COLS`: projects, estimates, costs, schedules, payments, settings, vendors, defects, worklogs, members, syncstate. 그리고 `quotes`(자동 견적 원본, 한 건 최대 약 95KB).

필드는 `CLAUDE.md`의 '데이터 구조' 절에 있습니다. 추가로 쓰는 settings 문서:
- `settings/trades` `{list:[...]}` 공종 목록
- `settings/holidays` `{days:{"YYYY-MM-DD":"이름"}}` 공휴일
- `settings/features` `{useLabor:true}` 공정 입력 창의 인건비 칸 켜기
- `settings/roles` 사람별 역할 ('사용자·권한' 화면, `pages/Users.jsx`)

설계 제안(정해진 것 아님):
- 처음에는 컬렉션마다 테이블 하나 + 자주 찾는 칸(id, projectId, date, status, updatedAt)만 열로 두고 나머지는 JSON 열로 두면, 프론트 모양을 그대로 받을 수 있어 빨리 붙습니다. 나중에 필요한 칸을 열로 꺼냅니다.
- 동시 수정 방지: `updatedAt` 또는 JPA `@Version`. 저장 때 받은 값이 DB와 다르면 409를 돌려주고, 화면은 "다른 사람이 먼저 고쳤습니다"로 안내.

## 4. 추천 작업 순서

1. **백엔드 기본 정리**: Java 21 확인, `application.yml` + `application-dev.yml`(H2) / `application-prod.yml`(DB는 환경 변수), JPA 추가, 공통 오류 응답.
2. **저장 API**: 컬렉션별 `GET /api/{col}`(목록), `GET /api/{col}/{id}`, `PUT /api/{col}/{id}`(저장, 없으면 생성), `DELETE /api/{col}/{id}`. 현장 삭제는 딸린 기록도 함께(프론트 `actions/sites.js` 참고).
3. **store.js 서버 모드**: `MODE`를 환경 변수(예: `VITE_STORE_MODE`)로 고르게 하고, 처음 열 때 불러오기 → 저장/삭제를 API로. 로컬 모드도 남겨 둡니다(개발·비교용).
4. **사진**: `POST /api/photos`, `GET /api/photos/{id}`. 저장소는 아직 미정(처음엔 서버 디스크, 나중에 오브젝트 스토리지).
5. **로그인·권한**: Spring Security. 역할은 관리자/실장/현장/보기, 권한표는 `perm.js`의 `PERM`과 똑같이 서버에도 둡니다. **서버에서도 반드시 권한 확인.** 금액(`money`) 권한이 없으면 금액 칸을 응답에서 빼는 것도 서버에서.
6. **실시간 반영**(SSE 권장) 또는 주기적 새로고침.
7. **기존 데이터 옮기기**: 원본 아티팩트에서 컬렉션별 JSON 내보내기 → 새 DB에 넣기. 사진은 내려받아 새 저장소에 올리고 id 바꾸기. 옮기는 동안 한쪽에서만 입력.
8. **구글 캘린더·공휴일**, **자동 견적(quote.html, 아직 폴더에 없음)**: 마지막.
9. **배포**: `deploy/`에 shell script(`set -e`, 실행 전 할 일 보여 주기), Nginx(정적 파일 + `/api` 프록시), HTTPS 필수, 매일 백업.

## 5. 지켜야 할 것 (CLAUDE.md 요약)

- 사용자가 "수정해"라고 할 때만 고칩니다. 답과 화면 문구는 한국어로, 쉬운 말로.
- `interior-erp.html`은 고치지 않습니다. 동작의 기준입니다.
- 견적 금액 계산(`frontend/src/lib/calc.js`, 원본 `estCalc`)은 원본과 결과가 정확히 같아야 합니다. 서버에서 금액을 다시 계산한다면 같은 규칙으로, 테스트로 비교하세요.
- 비밀번호·키·DB 접속 정보는 코드·git에 넣지 않습니다(`.env`, `.env.example`만).
- 테스트에는 가짜 데이터만(`frontend/src/dev/sample.js`). 운영 DB를 지우거나 구조를 바꿀 때는 백업 후 사장님 확인.
- 다 하면 `docs/TODO.md` 항목을 `[x]`로. 미룬 결정은 `docs/later.md`에 적습니다(지금 남은 질문들도 거기 있음).

## 6. 확인하는 방법

- 프론트: `cd frontend && npm install && npm run dev` → http://localhost:3000. `npm test`(원본과 계산·엑셀 읽기 비교, 14개)와 `npm run build`가 통과해야 합니다.
- 개발 모드 왼쪽 메뉴 아래 '개발용' 칸: 역할 바꿔 보기, 가짜 데이터 넣기/비우기.
- 원본 비교: 저장소 루트에서 `python3 -m http.server 3200 --bind 127.0.0.1` → http://127.0.0.1:3200/interior-erp.html. 그 탭 개발자 도구에서 `import('http://localhost:3000/src/dev/sample.js')`로 같은 가짜 데이터를 넣어 비교합니다.
- 백엔드: `cd backend && ./gradlew bootRun`(Windows는 `gradlew.bat bootRun`) → http://localhost:8080/api/health.
- Windows: "켜기"·"끄기"는 루트의 `run.bat`·`stop.bat`. 기록은 `logs/`.

## 7. git

- `origin` = hobby861116/gozip(읽기만), `fork` = Hyukjoo-Lee/gozip. main의 push는 fork로 갑니다(`branch.main.pushRemote=fork`).
- "반영" = `git pull` → `git add .` → 한국어 커밋 메시지로 `git commit` → `git push`.
