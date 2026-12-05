# GOZIP 현장장부

현장·견적·공정·작업일지·하자·수금·원가를 관리하는 인테리어 ERP입니다.
React 화면과 개발용 저장·사진 API를 연결했고, 개발 DB는 Oracle을 사용합니다.
작업 규칙은 [CLAUDE.md](CLAUDE.md), 진행 상태는 [docs/TODO.md](docs/TODO.md)를 봅니다.

## 실행 환경

- Java 21, Gradle Wrapper(저장소에 포함)
- Node.js 24 LTS: 공통 실행 도구·프론트·Prettier에서 사용
- Docker Desktop: 맥은 ARM64/AMD64, Windows는 WSL 2 기반 Linux 컨테이너
- 개발 DB: `gvenzl/oracle-free:23.26.4-slim-faststart`의 ARM64·AMD64 공통 이미지로 고정

Windows는 Intel/AMD 기반 Windows 11을 기준으로 구성했습니다. Windows 실기기 실행 검증은 남아 있습니다.

## 처음 준비하기

Java 21·Node.js 24·Docker Desktop을 설치하고 Docker Desktop을 켭니다.
Windows는 `JAVA_HOME`을 JDK 21 설치 폴더로, `PATH`에 `%JAVA_HOME%\bin`을 설정한 뒤 새 터미널을 엽니다.
맥의 공통 실행 도구는 설치된 Java 21을 자동으로 선택합니다.

```sh
java -version
node --version
docker version
```

프론트 의존성을 설치한 뒤 저장소 루트로 돌아옵니다. PowerShell에서 `npm` 실행이 막히면 `npm.cmd`를 사용합니다.

```sh
cd frontend
npm ci
cd ..
```

## 백엔드 실행 (macOS·Windows 공통)

저장소 루트에서 실행합니다.

```sh
node deploy/dev.mjs backend
```

최초 실행은 `deploy/oracle/.env`에 비밀번호를 임의 생성하고 Docker secrets용 파일을 준비합니다.
GOZIP 전용 Oracle을 시작하고 준비될 때까지 최대 10분 기다린 뒤 백엔드를 실행합니다.
첫 실행에는 Oracle 이미지·Gradle 의존성을 내려받는 시간이 추가됩니다.
기존 `.env`와 비밀번호는 재실행해도 유지합니다.

백엔드는 **127.0.0.1:8080**, Oracle은 **127.0.0.1:1522**입니다.
1521을 사용하는 다른 개발 DB와 구분하도록 기본 포트를 1522로 정했습니다.
연결 확인: http://localhost:8080/api/health (`status: ok`)

Spring이 `.env`를 자동으로 읽는 것은 아닙니다. 실행 도구가 설정을 읽고 DB 접속 환경 변수를 전달합니다.
직접 Gradle로 실행하려면 [backend/.env.example](backend/.env.example)의 값을 현재 터미널에 먼저 설정합니다.
macOS는 `backend`에서 `./gradlew bootRun`, Windows PowerShell은 `.\gradlew.bat bootRun`입니다.

## 프론트 실행

별도 터미널의 저장소 루트에서 실행합니다.

```sh
node deploy/dev.mjs frontend
```

화면: http://localhost:3000

이 명령은 서버 저장 모드로 실행합니다. 다른 사용자의 변경은 15초 간격과 창 복귀 시 갱신합니다.
기존 브라우저 기록·사진은 자동으로 Oracle로 옮겨지지 않습니다.
브라우저 저장 모드로 비교하려면 `frontend`에서 `VITE_STORE_MODE=local` 또는 미설정으로 `npm run dev`를 사용합니다.
가짜 데이터 넣기·비우기는 브라우저 저장 모드에서만 사용할 수 있습니다.

## 시작·종료 명령

아래 명령은 저장소 루트에서 실행합니다.

| 명령                            | 동작                                       |
| ------------------------------- | ------------------------------------------ |
| `node deploy/dev.mjs init`      | 초기 설정·비밀번호 파일 준비. 기존 값 유지 |
| `node deploy/dev.mjs db-up`     | GOZIP Oracle 시작·준비 확인                |
| `node deploy/dev.mjs db-status` | GOZIP DB 상태 확인                         |
| `node deploy/dev.mjs backend`   | Oracle 준비 후 백엔드 실행                 |
| `node deploy/dev.mjs frontend`  | 프론트를 서버 저장 모드로 실행             |
| `node deploy/dev.mjs db-stop`   | GOZIP Oracle 정상 종료. 저장 볼륨 유지     |

맥에서는 각 앱 터미널에서 `Ctrl+C`로 종료한 뒤 `db-stop`으로 DB를 끕니다.
Windows는 루트 `run.bat`으로 Oracle·백엔드·프론트를 함께 켜고 `stop.bat`으로 종료할 수 있습니다.
Java·Node.js·프론트 의존성은 먼저 설치해야 합니다. Windows 앱 실행 기록은 `logs/`에 남습니다.

## DB·사진 설정

| 항목                  | 설정                                              |
| --------------------- | ------------------------------------------------- |
| Oracle 개발 설정      | `deploy/oracle/.env` (자동 생성, git 제외)        |
| 기본 프로필           | `dev`, Oracle JDBC·Flyway·JPA 구조 검증           |
| DB 서비스 / 개발 계정 | `FREEPDB1` / `GOZIP_DEV`                          |
| 테스트 계정           | `GOZIP_TEST` (개발 계정과 별도 비밀번호)          |
| Oracle 데이터         | Docker 볼륨 `gozip-dev-oracle-data`               |
| 사진                  | `backend/data/photos/`, git 제외                  |
| 테이블 생성·변경 SQL  | `backend/src/main/resources/db/migration/oracle/` |
| DB 테스트             | Oracle `GOZIP_TEST`, Flyway 적용·구조 검증        |

Oracle 포트는 `.env`의 `ORACLE_PORT`로 바꾼 뒤 실행 도구를 다시 실행합니다.
백엔드 포트는 `PORT`, 직접 Gradle로 실행할 때 사진 경로는 `PHOTO_DIRECTORY`로 지정합니다.
DB 비밀번호는 `.env` 수정만으로 바뀌지 않습니다. [계정·비밀번호 안내](docs/oracle.md)를 확인합니다.

현재는 기존 화면 구조를 유지하는 공통 기록 테이블에 JSON을 CLOB으로 저장합니다.
업무별 테이블 분리·추가 외래 키는 후속 작업입니다.
상세 설명은 [DB 구조](docs/erd.md), [API 명세](docs/api.md)를 봅니다.

## 검증·포맷

Oracle 통합 테스트는 저장소 루트에서 실행합니다. 전용 `GOZIP_TEST` 계정의 가짜 데이터만 정리합니다.

```sh
node deploy/dev.mjs test-oracle
node --test deploy/dev.test.mjs
```

백엔드의 기본 `test`도 Oracle을 사용합니다. 위 실행 도구가 DB를 준비하고 테스트 접속 정보를 전달합니다.
직접 `./gradlew test` 또는 Windows의 `.\gradlew.bat test`를 실행하려면
`GOZIP_TEST_DB_URL`·`GOZIP_TEST_DB_PASSWORD`가 필요합니다. `oracleTest`는 같은 테스트를 실행하는 별칭입니다.
테스트 없이 실행 파일만 빌드하려면 `backend`에서 `./gradlew bootJar`를 실행합니다.
프론트는 `frontend`에서 `npm test`, `npm run build`로 검증합니다.
Java·YAML 포맷은 `backend`에서 처음 한 번 `npm ci` 후 `npm run format`, `npm run format:check`를 사용합니다.
프론트 포맷은 `frontend`에서 `npm run format`입니다. 자동 정리 훅도 각 폴더에 설치된 Prettier를 사용합니다.

## Windows 이전·운영 준비

기존 JSON 테이블을 업무별 테이블로 전환하는 방법은 [변환 안내](docs/migrate-store.md)를 봅니다.
루트에서 `node deploy/dev.mjs migrate-store`로 검사한 뒤 백엔드를 종료하고
`node deploy/dev.mjs migrate-store --apply`로 백업·변환·전체 대조를 실행합니다.
빈 신규 DB는 첫 실행 때 자동 활성화합니다. 전환 후 이전 `import-data` 도구의 입력은 차단됩니다.
원본·백업·보고서는 git에서 제외하며 로그인 계정은 유지합니다.

새 PC에서는 코드를 복제하고 공통 도구·프론트 의존성을 설치한 뒤 같은 실행 명령을 사용합니다.
DB 구조는 Flyway로 생성됩니다. 데이터·사진·비밀 설정은 Git에 포함되지 않으므로 별도로 이전해야 합니다.
이전 절차와 검증 범위는 [Oracle 안내](docs/oracle.md)에 정리했습니다.

H2 의존성·실행 프로필·테스트 설정은 제거했습니다. 이전 H2 데이터 파일은 보관하며,
제공받은 224건은 업무별 Oracle 테이블로 변환하며, 원본 공통 JSON 테이블은 보관합니다.

로그인·서버 권한 검사와 업무별 테이블 저장을 구현했습니다. 운영 Oracle 환경·사진 저장소 선정,
캘린더·자동 견적 화면, 실제 사진 파일 이전, 배포·자동 백업이 남아 있습니다.
저장·사진 API는 로그인과 서버 권한 검사를 적용하며 현재 `dev`/`test`에서만 열립니다.
