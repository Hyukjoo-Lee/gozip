# Oracle 개발 환경

2026-12-04. 개발 DB는 Docker Compose로 실행합니다. 운영 DB 구축·기존 데이터 이전과는 별도입니다.

## 구성

- `deploy/oracle/compose.yml`: 이미지 버전·공통 manifest digest 고정, CPU 아키텍처 자동 선택.
- `deploy/dev.mjs`: macOS·Windows 공통 실행 도구. Node.js 24 이상 필요.
- 개발 계정 `GOZIP_DEV`, 테스트 계정 `GOZIP_TEST`, 서비스 `FREEPDB1`.
- 기본 호스트 포트 1522, 127.0.0.1에만 바인딩. Docker 내부 리스너는 1521.
- 데이터 볼륨 `gozip-dev-oracle-data`. 정상 종료·컨테이너 재생성 후에도 유지.
- 테스트 계정은 최초 컨테이너 초기화 스크립트가 생성합니다.

이미지 사용법은 [유지관리자 문서](https://github.com/gvenzl/oci-oracle-free)를 봅니다.
Windows는 Docker Desktop의 WSL 2 기반 Linux 컨테이너를 사용합니다.

## 초기 설정·비밀번호

`node deploy/dev.mjs init` 또는 `backend`/`db-up` 최초 실행이 `.env.example`을 기준으로
`deploy/oracle/.env`를 만들고 서로 다른 임의 비밀번호 세 개를 생성합니다.
설정 값은 화면에 출력하지 않습니다. 이 파일과 `.secrets/`는 git에서 제외합니다.

| 변수                    | 용도                     |
| ----------------------- | ------------------------ |
| `ORACLE_PORT`           | 호스트 접속 포트         |
| `ORACLE_ADMIN_PASSWORD` | 초기 SYS·SYSTEM 비밀번호 |
| `DB_PASSWORD`           | GOZIP_DEV 비밀번호       |
| `ORACLE_TEST_PASSWORD`  | GOZIP_TEST 비밀번호      |

Docker에는 비밀번호 값 대신 `_FILE`과 파일 마운트로 전달합니다.
원본 설정 파일과 `.secrets` 상위 폴더는 소유자 전용 권한으로 생성합니다.
Windows의 파일 접근은 해당 사용자 계정의 접근 권한으로 관리합니다.
도구는 기존 `.env`를 덮어쓰지 않으며, 설정 오류나 비밀번호 파일 불일치가 있으면 중단합니다.
비밀번호는 10~128자이며 영문·숫자와 특수문자를 받습니다. 따옴표·역슬래시·`$`·`` ` ``·`#`·공백은 쓸 수 없습니다. 자동 생성을 권합니다.

Docker의 초기 비밀번호는 첫 DB 초기화에서만 적용됩니다.
변경할 때는 앱을 종료하고 관리 도구로 Oracle 계정 비밀번호를 먼저 변경한 뒤
`.env`와 대응하는 `.secrets` 파일을 같은 값으로 갱신하고 다시 실행합니다.
설정 파일이나 볼륨을 지우는 방식으로 비밀번호를 초기화하지 않습니다.
DB가 이미 있는데 설정 파일을 잃어버렸다면 보관해 둔 비밀 설정을 복구해야 합니다.

## Spring·Flyway

`dev`는 Oracle JDBC와 `db/migration/oracle`의 SQL을 사용하고 JPA는 `validate`만 수행합니다.
실행 도구가 환경 변수로 접속 정보를 전달합니다. Spring 자체는 `.env`를 읽지 않습니다.
직접 Gradle 실행 시 `backend/.env.example`을 참고합니다.

V1은 공통 기록 테이블·인덱스·JSON 유효성 제약 조건을 생성합니다.
V2는 로그인 계정, V3는 업무별 테이블과 전환 상태·보관 스냅샷 쓰기 방지 트리거를 생성합니다.
업무 값은 명시적 JDBC 컬럼 매핑, 계정은 JPA를 사용합니다. 메모·자동 견적 편집 원문은 CLOB입니다.
이미 적용한 SQL은 수정하지 않고 새 버전을 추가합니다.
`clean`과 기존 스키마 자동 baseline은 비활성화했습니다.
Oracle DDL은 자동으로 되돌릴 수 없는 경우가 있으므로 운영 변경은 백업과 사전 검증 후 수행합니다.

`prod`도 Oracle JDBC·Flyway·구조 검증 설정을 갖추고 접속 정보는 환경 변수로 받습니다.
운영 서버·계정 권한·에디션·백업과 인증은 아직 구축 전입니다. 실행 도구는 로컬 개발용입니다.

## 테스트·확인 범위

- `node deploy/dev.mjs test-oracle`: Oracle 준비 후 GOZIP_TEST 계정으로 기본 `test` 실행, API·CLOB·Flyway 검증.
- 직접 `./gradlew test` 실행 시에도 Oracle과 `GOZIP_TEST_DB_URL`·`GOZIP_TEST_DB_PASSWORD`가 필요합니다.
- Gradle `oracleTest`는 같은 `test`를 실행하는 별칭이며 중복 실행하지 않습니다.
- `node --test deploy/dev.test.mjs`: 설정 생성·재실행 보존·오류 중단·개발 연결 값 검증.
- Oracle 테스트의 계정 설정은 외부 Spring 환경 변수보다 우선하며 로컬 서비스 주소만 허용합니다.
- 테스트는 GOZIP_TEST의 가짜 기록을 정리하며 GOZIP_DEV에는 접근하지 않습니다.
- 맥에서 Oracle·백엔드 재시작 후 한글 기록·금액·사진 유지와 Flyway 재실행을 확인했습니다.
- Windows 실기기 실행과 Data Pump 이전·복구는 후속 검증입니다.

Windows에서는 기본 Gradle 명령에 `.\gradlew.bat`을 사용합니다.

## 실제 데이터 입력

H2 의존성·실행 프로필·테스트 설정은 제거하고 Oracle로 통일했습니다.
이전 H2 데이터 파일은 보관합니다. 기존 JSON 테이블의 최신 기록을 업무별 테이블로 옮길 때는
[변환 안내](migrate-store.md)의 `migrate-store`를 사용합니다. 빈 신규 설치는 자동 활성화합니다.
변환이 완료되지 않은 기존 DB에서는 새 백엔드 시작을 거부합니다. 전환 후 JSON 테이블 입력은 차단됩니다.

## Windows로 이전

새 PC에 Java 21·Node.js 24·Docker Desktop을 설치하고 저장소를 복제합니다.
프론트에서 `npm ci` 후 루트에서 `node deploy/dev.mjs backend` 또는 `run.bat`을 실행합니다.
새 설정과 DB가 만들어지며 Flyway가 같은 구조를 생성합니다.

기존 데이터를 옮길 때는 입력을 잠시 멈추고 Data Pump로 내보내기·가져오기를 수행합니다.
빈 스키마를 통째로 가져올지, Flyway 적용 스키마에 데이터만 가져올지 먼저 정해 중복 생성을 피합니다.
사진은 별도로 복사하고 계정·권한·Flyway 이력·기록 수·금액·사진 연결을 함께 검증합니다.
ARM 맥의 DB 파일·Docker 볼륨을 Windows에 그대로 복사하는 방법을 이전 절차로 사용하지 않습니다.
Data Pump 백업·복원 도구와 제공받을 JSON의 검증·INSERT 도구는 후속 작업입니다.
