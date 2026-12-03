# 개발 DB 구조 (Oracle)

2026-12-04 기준. 개발 DB는 Docker의 Oracle Free입니다. 운영도 Oracle을 사용하며 환경·에디션은 미정입니다.

## erp_documents

기존 프론트 기록 모양을 유지하기 위해 컬렉션을 구분하는 공통 저장 테이블을 먼저 사용합니다.
업무별 테이블·전용 DTO·금액 검증 등은 로그인과 업무 규칙을 붙이면서 구체화합니다.

| 열 | 용도 |
|---|---|
| document_key (PK) | `컬렉션:기록id`. 서로 다른 컬렉션의 같은 id를 구분 |
| collection_name | 컬렉션 이름. 조회용 인덱스 |
| document_id | 프론트에서 사용하는 기록 id |
| project_id | 관련 현장 id. 관련 기록 조회용 인덱스 |
| updated_at | 클라이언트 충돌 검사에 쓰는 서버 ISO 시각 |
| payload (CLOB) | JSON 유효성 제약 조건이 있는 본문. API에서 1MB 제한 |
| revision | JPA `@Version`으로 검사하는 내부 버전 |

관계는 API 서비스에서 검사합니다. 업무 기록 저장·삭제 시 해당 현장을 먼저 잠그고,
현장 삭제와 관련 기록 삭제를 하나의 트랜잭션으로 처리합니다.
현장 이동은 양쪽 현장을 id 순서대로 잠가 처리합니다.
업체·설정·사용자·동기화 상태는 현장 삭제에 포함하지 않습니다.

`payload`는 JSON을 직렬화한 Oracle CLOB이며 JPA `@Lob`으로 매핑합니다.
번호 열은 VARCHAR2 CHAR 단위, revision은 NUMBER(19,0)입니다.
기본 키 외에 `(collection_name, document_id)` 유일성 제약과 `payload IS JSON` 제약을 둡니다.
Flyway V1으로 생성하고 JPA는 구조를 검증합니다. 업무별 테이블 정규화·외래 키는 후속 설계입니다.

## 저장 위치·프로필

- `dev`: Oracle GOZIP_DEV, `127.0.0.1:1522/FREEPDB1`, Flyway 적용·구조 검증.
- `test`: 메모리 H2, 테스트용 스키마 생성/폐기, Flyway 비활성화.
- `test,test-oracle`: Oracle GOZIP_TEST, Flyway 적용·구조 검증. 개발 기록과 분리.
- `dev,h2`: 기존 `backend/data/gozip.mv.db` 확인용, 기존 개발 스키마 갱신 방식.
- `prod`: Oracle 환경 변수 연결·Flyway·구조 검증. 운영 환경·계정 권한·백업은 별도 구축 필요.
- Oracle 저장 파일은 Docker 볼륨 `gozip-dev-oracle-data`에 있습니다. 실행·이전은 `docs/oracle.md`를 봅니다.
- 사진: DB와 별도로 `backend/data/photos/<UUID>.<확장자>`. `PHOTO_DIRECTORY`로 바꿀 수 있습니다.

실제 데이터로 DB 구조를 바꿀 때는 백업 후 확인을 받습니다.
DB와 사진의 자동 백업·복구 스크립트는 배포 단계에서 작성합니다.
