# 현장장부 인테리어 ERP (GOZIP STUDIO)

인테리어 회사가 현장, 견적, 공정, 작업일지, 하자, 수금, 원가를 관리하는 ERP입니다.
사용자는 사장님 한 명과 팀원들이고, 휴대폰(갤럭시)에서도 자주 씁니다.

## 현재 상태와 목표

- **지금까지:** claude.ai 아티팩트로 만든 `interior-erp.html` 한 파일(HTML, CSS, JS 포함, 약 2,600줄)로 돌아갔습니다.
  - 데이터 저장, 사진, 로그인 사용자, 파일 저장, 구글 캘린더 연동은 claude.ai 런타임(`window.claude.use(...)`)이 맡았습니다.
- **목표:** 이 화면과 기능을 **React 프론트엔드 + Spring 백엔드 + 우리 DB** 구조로 옮기고, 서버와 도메인을 사서 shell script로 직접 배포합니다.
- `interior-erp.html`은 **기능과 화면의 기준(원본)** 으로 남겨 두고, 하나씩 `frontend/`와 `backend/`로 옮깁니다. 옮기는 동안 이 파일은 고치지 않습니다.
- 할 일 목록은 `docs/TODO.md`에 있습니다. 작업을 끝내면 해당 항목을 `[x]`로 바꿉니다.

## 폴더 구조

```
gozip/
  frontend/          React 프론트엔드 (Vite)
  backend/           Spring Boot 백엔드 (개발용 저장·사진 API)
  deploy/            공통 개발 실행 도구·Oracle Compose·배포용 script
  docs/              문서 (TODO, 설계, API 명세, 배포 절차 등)
  interior-erp.html  기존 아티팩트 원본 (이관 기준)
  CLAUDE.md          이 문서
```

- 문서는 모두 `docs/`에 둡니다. 예: `docs/TODO.md`, `docs/erd.md`, `docs/api.md`, `docs/deploy.md`
- 배포 스크립트는 모두 `deploy/`에 둡니다. 예: `deploy/build-frontend.sh`, `deploy/deploy-backend.sh`
- 루트에는 위 폴더와 공통 파일(README, CLAUDE.md, .gitignore)만 둡니다. `npm install`은 루트가 아니라 프론트 의존성은 `frontend/`, 백엔드 포맷 도구는 `backend/` 안에서 실행합니다.

## 스택

| 항목 | 결정 |
|---|---|
| 프론트엔드 | React 19 + Vite + React Router (JavaScript) |
| 백엔드 | Spring Boot, Java 21 (LTS) |
| 빌드 도구 | Gradle Wrapper |
| DB | 개발: Oracle Free (Docker) / 운영: Oracle, 환경·에디션 미정 |
| 사진 저장소 | 개발: 서버 디스크 / 운영: 미정 |
| 로그인/권한 | (미정, Spring Security 사용 예정) |
| 호스팅 / 도메인 | (미정) |
| 배포 | `deploy/`의 shell script |
| 웹 서버 | (미정, 권장: Nginx — 프론트 정적 파일 + `/api` 프록시) |
| HTTPS | 필수. 휴대폰 카메라와 파일 선택 때문 |

정해지면 이 표를 고칩니다.

## 프론트엔드 · 백엔드 약속

- 개발할 때 프론트는 `http://localhost:3000`, 백엔드는 `http://localhost:8080`에서 띄웁니다.
- 모든 백엔드 API 주소는 `/api`로 시작합니다. 개발 중에는 Vite가 `/api/*` 요청을 8080으로 넘겨 줍니다(`frontend/vite.config.js`).
- 운영에서는 웹 서버가 같은 도메인에서 프론트 파일과 `/api`를 함께 제공합니다. 그래서 CORS 설정은 따로 하지 않아도 됩니다.
- 요청과 응답은 JSON입니다. 날짜는 `YYYY-MM-DD`, 날짜·시간은 ISO 8601 형식으로 씁니다.
- 연결 확인용 API: `GET /api/health` (프론트 대시보드가 호출합니다).

### frontend 구조

```
frontend/src/
  api/          백엔드 호출 (client.js) — 모든 API 호출은 여기를 거칩니다
  components/   공통 컴포넌트 (테이블, 입력 창, 버튼 등)
  layouts/      레이아웃 (사이드바 등)
  pages/        화면 단위 (대시보드, 현장, 공정 일정 등)
  App.jsx       화면 주소(라우팅)
  main.jsx      시작 파일
```

- 원본의 화면 함수(`vDashboard`, `vProjects`, `vSchedule`, `vPayments`, `vCosts`, `vDefects`, `vPartners`, `vCalendar`)는 `pages/`의 화면 하나씩으로 옮깁니다.
- 원본의 `save()`, `dbRemove()`처럼 저장하는 부분은 `api/`를 통해 백엔드를 부르도록 바꿉니다.

### backend 구조

- 초기 서버 연결은 `store`의 공통 기록 저장 API, `photo`의 사진 API, `common`의 오류·헬스 체크로 구성합니다. 명세는 `docs/api.md`, 초기 구조는 `docs/erd.md`를 봅니다.

- 기능(도메인)별로 패키지를 나눕니다. 예: `project`, `estimate`, `schedule`, `payment`, `cost`, `worklog`, `defect`, `vendor`, `member`
- 각 패키지 안에 controller, service, repository, 엔티티/DTO를 둡니다.
- 설정은 `application.yml`에 두고, 개발/운영은 `application-dev.yml`, `application-prod.yml`로 나눕니다.

## 작업 규칙

- 화면 문구, 토스트, 안내문은 모두 **한국어**로 씁니다. 짧고 쉬운 말로 씁니다.
- 사장님은 개발자가 아닙니다. 설명할 때 코드 용어 대신 화면에서 보이는 이름(예: '공정 일정', '작업자·팀 칸')을 씁니다.
- 기능을 바꾼 뒤에는 로컬에서 먼저 확인합니다. 확인하지 못한 것은 확인 못 했다고 말합니다.
- 기능을 옮길 때는 원본(`interior-erp.html`)과 동작이 같은지 비교합니다. 특히 견적 금액 계산(`estCalc`)은 원본과 결과가 정확히 같아야 합니다.
- 휴대폰 화면에서도 쓸 수 있게 만듭니다.
- 비밀번호, API 키, DB 접속 정보는 코드나 git에 넣지 않습니다. `.env`나 환경 변수로 두고 `.gitignore`에 넣습니다. 예시 값은 `.env.example`에만 둡니다.
- 운영 데이터(실제 현장, 고객 연락처)는 개인 정보입니다. 테스트에는 가짜 데이터를 씁니다.
- 운영 DB를 지우거나 구조를 바꾸는 작업은 먼저 백업하고, 사장님께 확인받은 뒤에 합니다.
- 배포 스크립트는 실행 전에 무엇을 하는지 화면에 보여 주고, 실패하면 바로 멈추게(`set -e`) 만듭니다.

## 옮길 때 바꿀 곳 (claude.ai 런타임 → React + Spring)

원본에서 바꿀 곳은 `interior-erp.html` 안에서 `claude.use(` 로 검색하면 나옵니다.

1. **데이터 저장 (`db`)**
   - 원본: 컬렉션별 실시간 구독(`onSnapshot`), `save(col,obj)`, `dbRemove(col,id)`
   - 바꿀 방법: Spring REST API(목록, 조회, 저장, 삭제)로 바꿉니다. 여러 명이 동시에 보는 화면이라 실시간 반영(웹소켓/SSE)이나 주기적 새로고침 중 하나가 필요합니다.
2. **사진 (`assets`)**
   - 원본: `assets.upload(blob)`로 올리고 db에는 id만 저장합니다. 화면에서는 `/_blob/<id>` 주소로 씁니다.
   - 바꿀 방법: 백엔드 업로드 API와 사진 저장소로 바꿉니다. 프론트에서는 사진 주소를 만드는 함수 하나(`photoUrl`)만 바꾸면 되게 합니다.
3. **로그인 사용자 (`user`)**
   - 원본: `ME.id`, `isOwner`, `can(...)`. 권한은 `settings`/`members` 컬렉션 기준으로 나눕니다.
   - 바꿀 방법: Spring Security로 로그인(아이디/비밀번호 또는 카카오·구글 로그인)과 권한 확인을 합니다. **권한 확인은 서버에서도 반드시 합니다**(화면에서만 막으면 안 됨).
4. **파일 저장 (`downloads`)**
   - 원본: PDF와 CSV를 `downloads.save`로 저장합니다.
   - 바꿀 방법: 브라우저 기본 다운로드(Blob과 `<a download>`)로 바꿉니다.
5. **구글 캘린더 (`mcp` Google Calendar)**
   - 원본: claude.ai 커넥터로 일정을 만들고, 고치고, 지우고, 읽습니다.
   - 바꿀 방법: 백엔드에서 Google Calendar API와 OAuth로 직접 연동합니다. 동기화 규칙(`fullSync`, `push`, `pullFields`)은 그대로 쓸 수 있습니다.
   - 공휴일은 `watchHolidays`가 구글 '대한민국의 휴일' 캘린더에서 가져옵니다. 이것도 백엔드에서 받아 오거나 공휴일 API를 씁니다.
6. **자동 견적 (`quote.html`)**
   - 원본: 같은 아티팩트 안의 별도 파일을 iframe으로 띄우고, postMessage RPC(`db.*`, `erp.*`)로 ERP 저장소를 같이 씁니다.
   - 바꿀 방법: React 화면으로 옮기거나, 파일을 함께 옮기고 RPC가 새 API를 쓰게 맞춥니다. (이 파일은 아직 폴더에 없습니다. 아티팩트에서 따로 꺼내야 합니다.)
7. **기존 데이터 옮기기**
   - 아티팩트 db의 각 컬렉션을 JSON으로 내보내서 새 DB에 넣습니다.
   - 사진은 각 사진의 asset을 내려받아 새 저장소에 올리고, 기록에 저장된 사진 id를 새 주소로 바꿉니다.
   - 옮기는 동안에는 한쪽에서만 입력하게 합니다.

## 데이터 구조 (원본 기준)

컬렉션과 주요 필드입니다. DB 테이블과 Spring 엔티티를 설계할 때 기준으로 씁니다.

- **projects:** name, client, phone, address, area, status(상담/견적/계약/시공중/완료/미계약/보류), start, end, startTbd, contract, calKey, memo
- **estimates:** projectId, title, date, status(작성중/제출/확정), marginRate, vat, roundDown, roundUnit
  - items[]: trade, name, spec, unit, qty, price
  - quoteId: 자동 견적에서 만든 견적일 때만 있음
- **quotes:** 자동 견적 원본입니다. 한 건이 크면 약 95KB입니다.
- **schedules:** projectId, trade, team, start, end, workers, wage, days, memo, order, defectId, trashed
  - gcal: eventId, calendarId, hash, gUpdated, imported
- **payments:** projectId, stage, amount, due, paid, paidDate, memo, gcal
- **costs:** projectId, date, trade, type, status, item, vendor, amount, memo
- **worklogs:** projectId, date, weather, work, issue, workers, crew, photos[], author
  - items[]: trade, team, workers, work
- **defects:** projectId, date, status, reporter, phone, location, trade, content, team, visitDate, charge, cost, doneDate, scheduleId, photos[], memo
- **vendors:** name, trade, phone, owner, account, memo
- **settings:** trades(공종 목록), calendar(연동 설정), holidays
- **members:** 사용자별 권한
- **syncstate:** 캘린더 마지막 동기화 시각
- 모든 문서에 updatedAt이 있습니다. 캘린더 충돌 판단과 동시 수정 방지에 씁니다.

## 원본 코드 구조 (interior-erp.html, 이관 참고용)

- 상태: 전역 `S`에 컬렉션별 배열이 있고, `ui`에는 화면 상태가 들어갑니다.
- 저장: `save()`, `dbRemove()`, `byId()`를 씁니다.
- 권한: `can(x)`, `deny(x)`, `has('money')`, `readOnly`를 씁니다. 수정 기능 첫 줄에는 `if(deny('...'))return;`이 들어갑니다.
- 화면: `route()`가 해시를 보고 화면을 고르고, `render()`가 다시 그립니다.
- 입력 창: `openForm({title,fields,data,onSave,onDelete,extra})`를 씁니다. 작성 중인 내용은 localStorage에 임시 저장됩니다. React로 옮길 때도 이 동작을 유지합니다.
- 업체 고르기: `vendorsFor`, `vendorList`, `bindTradeVendors`, `drawVendorPick`. 휴대폰용으로 입력 칸 아래에 업체 버튼을 둡니다.
- 견적:
  - 편집기: `editEstimate`, `edRows`, `edRead`, `edTotals`
  - 금액 계산: `estCalc(e)`. 절사 단위는 `roundUnit`이고 기본값은 10000입니다.
  - 공종별 묶기: `estGroups`
- 엑셀 견적 불러오기:
  - 읽기: `loadXlsx`(SheetJS 0.18.5), `parseEstimateBook`, `xlPick`, `applyImport`
  - 공종 분류: `mapTrade`
  - 결과는 엑셀의 '총공사비'와 맞는지 비교해서 보여 줍니다.
- 사진:
  - 함수: `bindPhotos`, `photoBox`, `FORM_PHOTOS`
  - 휴대폰에서 숨긴 file input은 열리지 않습니다. 그래서 버튼 위에 투명한 input을 겹쳐 놓습니다. React에서도 같은 방식을 씁니다.
- 공정 일정: 간트, 달력(`monthCal`), 날짜별 목록, 끌어서 순서 바꾸기, 공정표 PDF
- PDF:
  - 종류: 하자, 견적서, 공정표
  - jsPDF 2.5.1을 쓰고, 한글이 깨지지 않게 캔버스에 그린 그림을 넣습니다.
  - 저장 전에 미리보기 창(`pvOpen`/`pvFill`)을 거칩니다.
- 공종 목록은 `TRADES`(settings/trades)에서 가져오고, 색은 `tcol(t)`로 정합니다.
- 외부 스크립트는 cdnjs에서 불러옵니다(xlsx 0.18.5, jspdf 2.5.1). React로 옮기면 npm 패키지로 설치합니다. 글꼴은 IBM Plex Sans KR입니다.

## 로컬 실행

### 프론트엔드

```bash
cd frontend
npm install
npm run dev      # http://localhost:3000
```

- Windows PowerShell에서 `npm`이 "스크립트를 실행할 수 없으므로"라는 오류를 내면 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`를 한 번 실행하거나 `npm.cmd`를 씁니다.
- 백엔드를 띄우지 않으면 터미널에 `/api/health` 프록시 오류(`ECONNREFUSED`)가 나옵니다. 정상입니다.
- 코드 정리는 Prettier로 합니다. Claude가 `frontend/` 또는 `backend/` 파일을 고치면 각 폴더의 도구·설정으로 자동 정리됩니다(`.claude/settings.json` 훅).
  직접 고친 뒤에는 해당 폴더에서 `npm run format`을 실행합니다. 백엔드는 `prettier-plugin-java`로 Java와 기본 YAML 포맷을 지원하며, 처음 한 번 `backend`에서도 `npm install`이 필요합니다. 백엔드 포맷 검사는 `npm run format:check`입니다.

### 백엔드

- Java 21이 필요합니다(`java -version`으로 확인).
- 루트에서 `node deploy/dev.mjs backend`로 Oracle 준비·환경 변수 전달 후 실행합니다. Node.js 24와 Docker Desktop이 필요합니다. 기본 Oracle 접속 포트는 1522입니다.
- 개발 기록은 `GOZIP_DEV`, Oracle 통합 테스트는 전용 `GOZIP_TEST` 계정으로 분리합니다. `node deploy/dev.mjs test-oracle`로 검증합니다.
- 기본 `test`도 Oracle 전용 GOZIP_TEST 계정을 사용합니다. 루트에서 `node deploy/dev.mjs test-oracle`로 DB 준비·테스트 환경 변수 전달 후 실행합니다. H2 의존성과 프로필은 제거했습니다.
- 기본 `dev`는 127.0.0.1:8080에서만 열립니다. 로그인·권한 구현 전이며 저장·사진 API는 `dev`/`test` 전용입니다.
- 루트에서 `node deploy/dev.mjs frontend`로 서버 저장 모드 프론트를 실행합니다. 자세한 설정·이전 방법은 `README.md`, `docs/oracle.md`를 봅니다.

### 원본 화면

- `interior-erp.html`을 로컬 웹서버로 띄워 봅니다. 로컬에서는 db 없이 '이 브라우저에만 저장' 모드로 열립니다.

## 운영할 때 신경 쓸 것

- **백업:** DB와 사진을 매일 자동으로 백업하고, 복구가 되는지도 가끔 확인합니다. 백업 스크립트도 `deploy/`에 둡니다.
- **사진 용량:** 휴대폰에서 줄여서 올리고, 한 장이 약 0.15~0.2MB입니다. 작업일지 사진이 계속 쌓이므로 저장소 비용을 계산해 둡니다.
- **처음 열 때 속도:** 원본은 열 때 모든 기록을 불러옵니다. 새 구조에서는 최근 현장만 먼저 불러오고, 나머지는 필요할 때 불러옵니다(페이지 나누기).
- **동시 수정:** 두 사람이 같은 기록을 고칠 때 덮어쓰지 않게 updatedAt이나 버전(JPA `@Version`)으로 막습니다.

## 지켜야 할 룰
1. 내가 수정 하라고 할 때만 수정한다.
2. 한글로 대답한다.
3. "반영"이라고 하면 git에서 다음 순서로 진행한다.
   1. `git pull`
   2. `git add .`
   3. 바뀐 내용을 보고 commit 메시지를 한글로 작성해서 `git commit`
   4. `git push`
4. "업데이트"라고 하면 main 브랜치를 받아온다(`git pull origin main`).
5. "켜기"라고 하면 백엔드(8080)와 프론트엔드(3000)를 켠다(`run.bat`). 이미 켜져 있는 쪽은 그대로 둔다.
   - 다 켜지면 화면 주소(http://localhost:3000)와 백엔드 연결 확인(http://localhost:8080/api/health) 결과를 알려 준다.
   - Claude가 켤 때 `run.bat`이 안 되면 따로 켠다: `backend`에서 `gradlew.bat bootRun`, `frontend`에서 `npm.cmd run dev`. 기록은 `logs/`에 남긴다.
6. "끄기"라고 하면 백엔드와 프론트엔드를 끈다(`stop.bat`). 꺼졌는지 8080·3000 포트로 확인해서 알려 준다.
