-- 로그인 계정. 비밀번호는 BCrypt 해시만 저장합니다.
CREATE TABLE erp_accounts (
    account_id VARCHAR2(36 CHAR) NOT NULL,
    login_id VARCHAR2(40 CHAR) NOT NULL,
    display_name VARCHAR2(40 CHAR) NOT NULL,
    password_hash VARCHAR2(100 CHAR) NOT NULL,
    role_name VARCHAR2(10 CHAR) NOT NULL,
    active NUMBER(1, 0) NOT NULL,
    created_at VARCHAR2(40 CHAR) NOT NULL,
    last_seen VARCHAR2(10 CHAR),
    revision NUMBER(19, 0) NOT NULL,
    CONSTRAINT pk_erp_accounts PRIMARY KEY (account_id),
    CONSTRAINT uq_erp_accounts_login UNIQUE (login_id),
    CONSTRAINT ck_erp_accounts_role CHECK (role_name IN ('관리자', '실장', '현장', '보기')),
    CONSTRAINT ck_erp_accounts_active CHECK (active IN (0, 1))
);
