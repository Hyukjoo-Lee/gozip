# GOZIP 현장장부

현장·견적·공정·작업일지·하자·수금·원가를 관리하는 인테리어 ERP입니다.
React 화면 이관을 마쳤고, 로컬 개발용 서버 저장 API를 연결했습니다.
작업 규칙은 [CLAUDE.md](CLAUDE.md), 진행 상태는 [docs/TODO.md](docs/TODO.md)를 봅니다.

## 실행 환경

- Java 21, Gradle Wrapper(저장소에 포함)
- Node.js 24 LTS 권장. 현재 프론트는 22.12 이상도 지원합니다(`node -v`로 확인).
- 현재 개발 DB는 H2 파일 방식입니다. 별도 DB 설치 없이 서버를 다시 켜도 기록이 남습니다.
- 사용할 DB는 Oracle로 결정했습니다. 아래 'Oracle 구축 계획'에 따라 연결을 추가할 예정입니다.

## 백엔드 설정·실행 (현재 H2 기준)

아래 명령은 저장소 루트에서 시작합니다. Gradle은 저장소의 Wrapper를 사용하므로 별도로 설치하지 않아도 됩니다.

### macOS

Java 21을 설치한 뒤 현재 터미널에서 사용할 Java를 고릅니다.

```sh
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export PATH="$JAVA_HOME/bin:$PATH"
java -version
cd backend
./gradlew bootRun
```

`java -version`에 21이 표시되는지 확인합니다. 처음 실행할 때는 Gradle과 의존성을 내려받습니다.

### Windows (PowerShell)

Java 21을 설치하고 `JAVA_HOME`을 설치한 JDK 폴더로 지정합니다.
`PATH`에는 `%JAVA_HOME%\bin`을 추가한 뒤 새 PowerShell 창을 엽니다.

```powershell
java -version
cd backend
.\gradlew.bat bootRun
```

`java -version`에 17 등 다른 버전이 보이면 `JAVA_HOME`과 `PATH`를 먼저 확인합니다.
Node.js 24도 설치하면 프론트와 백엔드 Prettier를 같은 환경에서 사용할 수 있습니다.

### 실행 확인·종료

기본 프로필은 `dev`, 주소는 `127.0.0.1:8080`입니다. 브라우저에서 아래 주소를 열면
`status`가 `ok`인 JSON이 나와야 합니다.

http://localhost:8080/api/health

이 API는 서버 응답만 확인합니다. DB 저장 여부는 프론트를 서버 모드로 실행하고
가짜 현장 등록 → 서버 재시작 → 같은 현장이 남아 있는지 순서로 확인합니다.
터미널에서 직접 실행한 백엔드는 `Ctrl+C`로 종료합니다.

Windows에서 프론트·백엔드를 함께 켤 때는 루트의 `run.bat`, 끌 때는 `stop.bat`을 사용합니다.
실행 기록은 `logs/`에 남습니다. 현재 이 스크립트에는 Oracle 시작·대기 처리가 없습니다.

### 설정 파일·환경 변수

| 파일 | 용도 |
|---|---|
| `backend/src/main/resources/application.yml` | 공통 설정과 기본 프로필 |
| `backend/src/main/resources/application-dev.yml` | 현재 개발용 H2 연결, 로컬 접속, 스키마 자동 갱신 |
| `backend/src/main/resources/application-prod.yml` | 운영 DB 환경 변수와 스키마 검증을 위한 틀 |
| `backend/src/test/resources/application-test.yml` | 테스트 전용 메모리 H2 |
| `backend/.env.example` | 환경 변수 작성 예시 |

| 환경 변수 | 용도 | 미설정 시 현재 동작 |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | 실행할 프로필 | `dev` |
| `PORT` | 백엔드 포트 | 8080 |
| `DB_URL` | DB 접속 주소 | `dev`의 H2 파일 DB |
| `DB_USERNAME` | DB 접속 계정 | `dev`의 H2 기본 계정 |
| `DB_PASSWORD` | DB 접속 비밀번호 | `dev`의 H2 기본값 |
| `PHOTO_DIRECTORY` | 사진 저장 폴더 | 백엔드 실행 폴더 기준 `data/photos` |

기본 H2 개발 실행에는 별도 환경 변수 설정이 필요하지 않습니다.
값을 바꾸려면 macOS는 현재 셸의 환경 변수, Windows PowerShell은 `$env:변수명`으로 설정한 뒤
같은 터미널에서 백엔드를 실행합니다. 비밀번호와 실제 접속 정보는 git에 올리지 않습니다.

**Spring은 `.env`를 자동으로 읽지 않습니다.** `backend/.env.example`을 `.env`로 복사하는 것만으로는
설정이 적용되지 않습니다. 공통 실행 도구가 설정 파일을 읽어 전달하는 기능은 Oracle 구축 시 추가합니다.

기록은 `backend/data/`, 사진은 `backend/data/photos/`에 저장하며 git에서 제외합니다.
다른 PC에서 저장소를 복제해도 이 데이터는 함께 내려오지 않습니다.

## Oracle 구축 계획 (macOS·Windows 공통)

Oracle 연결은 아직 구현 전입니다. 현재 의존성은 H2이며, Oracle JDBC 드라이버·Flyway·Compose 설정은
아래 순서로 추가합니다. 접속 환경 변수만 Oracle로 바꿔서는 현재 서버를 실행할 수 없습니다.

| 단계 | 작업 | 완료 기준 |
|---|---|---|
| 1. 공통 DB 환경 | `deploy/oracle/compose.yml` 작성, ARM64·AMD64를 지원하는 동일 버전 이미지 고정 | 맥과 Windows에서 같은 Oracle 버전으로 실행 |
| 2. 계정·저장 공간 | GOZIP 전용 계정, 이름 있는 Docker 볼륨, 로컬 접속 설정 | DB 컨테이너를 재생성해도 기록 유지 |
| 3. 서버 연결 | JDBC 추가, 현재 JSON 본문의 `TEXT`를 Oracle용 `CLOB` 매핑으로 변경 | 한글·큰 견적·수정 충돌·현장 삭제 검증 |
| 4. 구조 관리 | 업무별 테이블 설계, Flyway 생성·변경 SQL 작성, `ddl-auto=validate` 적용 | 새 DB에 같은 구조를 재현하고 기존 DB에는 변경분만 적용 |
| 5. 실행 도구 | 설정 파일 읽기 → Oracle 시작·준비 확인 → 백엔드 → 프론트 순서로 통일 | macOS 명령과 Windows `run.bat`에서 같은 흐름으로 실행 |
| 6. PC 이전 검증 | Windows 신규 복제, 설정 작성, 데이터·사진 복원, 테스트 | 맥과 같은 기록·사진·저장 동작 확인 |

맥에서는 Docker Desktop, Windows에서는 Docker Desktop의 WSL 2 기반 Linux 컨테이너를 사용하는 방향입니다.
백엔드 Java와 프론트 Node.js는 각 PC에서 실행합니다. Windows는 Intel/AMD 기반 Windows 11을 기준으로
계획하며, 실제 설치 전에 PC 사양과 가상화·WSL 2 사용 가능 여부를 확인합니다.
개발용 Oracle Free와 별도로 운영 Oracle의 버전·에디션·서버 환경은 선정해야 합니다.

### Windows로 옮길 때

1. Git으로 코드를 복제하고 Java 21·Node.js 24·Docker Desktop을 설치합니다.
2. PC별 비밀 설정을 준비하고, 구현된 공통 실행 도구로 Oracle과 앱을 켭니다.
3. Flyway로 DB 구조를 맞춥니다. 가짜 데이터만 필요하면 새 DB에서 시작합니다.
4. 기존 기록이 필요하면 입력을 잠시 멈춘 뒤 Oracle Data Pump로 내보내기·가져오기를 수행합니다.
5. 사진 파일도 별도로 복사하고, 기록 수·견적 금액·사진 연결·재시작 후 저장 유지를 확인합니다.

Git은 코드와 DB 변경 SQL을 옮깁니다. DB 데이터·사진·비밀 설정은 별도로 이전합니다.
데이터 이전은 Oracle 연결과 백업·복원 도구를 구현한 뒤 검증하며, 현재 H2/브라우저 기록을
Oracle로 옮기는 절차도 별도로 준비해야 합니다.

## 프론트 실행

```sh
cd frontend
npm install
```

서버 저장을 사용하려면 `frontend/.env.example`을 `frontend/.env.local`로 복사합니다.
기존 `.env.local`이 있으면 덮어쓰지 말고 `VITE_STORE_MODE=server`를 추가합니다.

```sh
npm run dev
```

화면: http://localhost:3000

`VITE_STORE_MODE=local` 또는 미설정이면 기존 브라우저 저장 방식입니다.
모드를 바꾼 뒤에는 프론트 개발 서버를 다시 켭니다.
브라우저에 있던 기록과 사진은 자동으로 서버에 옮겨지지 않으며, 기존 저장 내용도 지우지 않습니다.
서버 모드에서는 다른 사용자의 변경 내용을 15초마다, 또는 창으로 돌아왔을 때 불러옵니다.
가짜 데이터 넣기·비우기는 로컬 모드에서만 사용할 수 있습니다.

## 검증

```sh
cd backend
./gradlew test bootJar
```

Windows PowerShell에서는 `backend`에서 `.\gradlew.bat test bootJar`를 실행합니다.

```sh
cd frontend
npm test
npm run build
```

테스트는 메모리 DB와 임시 사진 폴더의 가짜 데이터만 사용합니다.
API 규격은 [docs/api.md](docs/api.md), 개발 DB 구조는 [docs/erd.md](docs/erd.md)에 있습니다.

## 코드 포맷

프론트는 `frontend`에서 `npm run format`을 실행합니다.
백엔드 Java·YAML은 `backend`에서 아래 명령으로 정리합니다.

```sh
npm install
npm run format
npm run format:check
```

백엔드 포맷 도구는 개발용 의존성입니다. Java 서버 실행·빌드에는 필요하지 않습니다.
Claude의 파일 수정 후 자동 정리 훅도 각 폴더에 설치된 Prettier를 사용합니다.

## 다음 작업

로그인·서버 권한 검사, 업무별 여러 기록의 일괄 처리, 운영 DB·사진 저장소 선정,
캘린더·자동 견적, 기존 데이터 이전, 배포·백업이 남아 있습니다.
현재 저장·사진 API는 인증 구현 전의 로컬 개발용으로 `dev`/`test`에서만 열리며,
`prod` 설정은 운영 환경 변수와 스키마 검증을 위한 틀입니다.
