CREATE TABLE erp_documents (
    document_key VARCHAR2(170 CHAR) NOT NULL,
    collection_name VARCHAR2(30 CHAR) NOT NULL,
    document_id VARCHAR2(128 CHAR) NOT NULL,
    project_id VARCHAR2(128 CHAR),
    updated_at VARCHAR2(40 CHAR) NOT NULL,
    payload CLOB NOT NULL,
    revision NUMBER(19, 0) NOT NULL,
    CONSTRAINT pk_erp_documents PRIMARY KEY (document_key),
    CONSTRAINT uq_erp_document_id UNIQUE (collection_name, document_id),
    CONSTRAINT ck_erp_document_json CHECK (payload IS JSON)
);

CREATE INDEX idx_documents_collection ON erp_documents (collection_name);
CREATE INDEX idx_documents_project ON erp_documents (project_id);
