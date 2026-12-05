# 개발 DB 구조 (Oracle)

2026-12-04 기준. 개발 DB는 Docker의 Oracle Free이며 GOZIP_DEV를 사용합니다.

업무 값은 현장·견적·공정·원가·수금·하자·작업일지 등의 개별 컬럼에 저장합니다.
[관계도와 저장 규칙](erd-relational.md), [전체 컬럼 사전](schema-relational.md),
[참고용 DDL](schema-relational.sql), [변환·확인 방법](migrate-store.md)을 봅니다.

## 현재 저장 구조

- Flyway V1: ERP_DOCUMENTS. 이전 공통 JSON 저장소이며 변환 후에는 읽기 전용 보관 스냅샷입니다.
- Flyway V2: ERP_ACCOUNTS. 로그인·비밀번호 해시·현재 권한. 기존 계정을 유지합니다.
- Flyway V3: 업무·상세 23개와 ERP_STORAGE_STATE 관리 테이블. 문서 메타데이터는 ERP_RECORDS, 실제 값은 업무 컬럼에 저장합니다.
- RelationalSchema/Codec/Store가 JSON API와 명시적 Oracle 컬럼을 변환합니다. JDBC는 Spring 트랜잭션에 참여하고 계정은 JPA를 유지합니다.
- revision·updatedAt으로 충돌을 검사하고 연결된 하자/공정은 한 트랜잭션으로 변경합니다. 실시간 알림은 커밋 후에만 보냅니다.
- 사진 파일은 DB 외부에 보관하고 ERP_PHOTOS와 연결 테이블에 메타데이터·순서를 저장합니다. 원본에 파일이 없는 참조는 MISSING입니다.

업무 변환은 최신 ERP_DOCUMENTS를 백업한 뒤 전용 CLI가 수행합니다.
변환 실패 시 데이터와 활성화 표시는 함께 롤백하며, 생성된 Oracle DDL은 남습니다.
기존 기록이 있는데 변환이 완료되지 않은 DB에서는 새 백엔드가 시작되지 않습니다.
ACTIVE 이후 ERP_DOCUMENTS 변경은 트리거로 차단합니다.

## 저장 위치·프로필

- `dev`: Oracle GOZIP_DEV, `127.0.0.1:1522/FREEPDB1`.
- `test`: Oracle GOZIP_TEST. 가짜 데이터로 개발 기록과 분리합니다.
- `prod`: Oracle 환경 변수를 사용합니다. 운영 환경·계정 권한·백업은 별도 구축 대상입니다.
- DB 파일: Docker 볼륨 `gozip-dev-oracle-data`.
- 사진 파일: `backend/data/photos/<UUID>.<확장자>`. `PHOTO_DIRECTORY`로 변경합니다.

실행·Windows 이전 절차는 [Oracle 안내](oracle.md)를 봅니다.
운영 DB 구조 변경은 백업과 사용자 확인 후 진행합니다.
