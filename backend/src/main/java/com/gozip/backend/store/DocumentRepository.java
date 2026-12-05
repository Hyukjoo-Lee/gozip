package com.gozip.backend.store;

import com.gozip.backend.common.ApiException;
import jakarta.annotation.PostConstruct;
import java.util.*;
import org.springframework.boot.sql.init.dependency.DependsOnDatabaseInitialization;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Repository
@DependsOnDatabaseInitialization
@Transactional
class DocumentRepository {

  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  DocumentRepository(JdbcTemplate jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  @PostConstruct
  void ready() {
    // 빈 신규 설치만 자동 활성화. 기존 기록이 있으면 명시적인 변환/원본 대조가 필요합니다.
    jdbc.update(
      "UPDATE ERP_STORAGE_STATE SET storage_state='ACTIVE',source_count=0,converted_at=SYSTIMESTAMP WHERE id=1 AND storage_state='PENDING' AND NOT EXISTS (SELECT 1 FROM ERP_DOCUMENTS) AND NOT EXISTS (SELECT 1 FROM ERP_RECORDS)"
    );
    if (
      !"ACTIVE".equals(
        jdbc.queryForObject(
          "SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1",
          String.class
        )
      )
    ) throw new IllegalStateException(
      "업무 테이블 변환이 필요합니다. 서버를 종료하고 node deploy/dev.mjs migrate-store --apply를 실행해 주세요."
    );
  }

  void lockWrites() {
    String state = jdbc.queryForObject(
      "SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1 FOR UPDATE",
      String.class
    );
    if (!"ACTIVE".equals(state)) throw new IllegalStateException(
      "저장소 전환이 완료되지 않았습니다."
    );
    // 이 값은 업무 변경과 같은 트랜잭션에서 커밋되어 일관된 묶음 조회를 보장합니다.
    jdbc.update(
      "UPDATE ERP_STORAGE_STATE SET generation=generation+1 WHERE id=1"
    );
  }

  public List<StoredDocument> findAll() {
    return jdbc.execute(
      (ConnectionCallback<List<StoredDocument>>) db ->
        new RelationalStore(db, json)
          .readAll()
          .stream()
          .map(this::document)
          .toList()
    );
  }

  public Optional<StoredDocument> findById(String key) {
    return jdbc.execute(
      (ConnectionCallback<Optional<StoredDocument>>) db ->
        new RelationalStore(db, json).find(key).map(this::document)
    );
  }

  public Optional<StoredDocument> lockByKey(String key) {
    jdbc.queryForList(
      "SELECT record_key FROM ERP_RECORDS WHERE record_key=? FOR UPDATE",
      key
    );
    return findById(key);
  }

  public List<StoredDocument> findByCollectionOrderByDocumentId(
    String collection
  ) {
    return findAll()
      .stream()
      .filter(d -> d.collection.equals(collection))
      .sorted(Comparator.comparing(d -> d.documentId))
      .toList();
  }

  public List<StoredDocument> findByProjectIdAndCollectionIn(
    String project,
    Collection<String> collections
  ) {
    return findAll()
      .stream()
      .filter(
        d ->
          Objects.equals(project, d.projectId) &&
          collections.contains(d.collection)
      )
      .toList();
  }

  public void saveAndFlush(StoredDocument doc) {
    try {
      doc.revision = jdbc.execute(
        (ConnectionCallback<Long>) db ->
          new RelationalStore(db, json).write(
            new RelationalStore.RecordData(
              doc.collection,
              doc.documentId,
              (ObjectNode) json.readTree(doc.payload),
              doc.revision == null ? 0 : doc.revision
            ),
            doc.revision
          )
      );
    } catch (IllegalArgumentException e) {
      throw new ApiException(HttpStatus.BAD_REQUEST, e.getMessage());
    }
  }

  public void delete(StoredDocument doc) {
    jdbc.execute(
      (ConnectionCallback<Void>) db -> {
        new RelationalStore(db, json).delete(doc.collection, doc.documentId);
        return null;
      }
    );
  }

  public void flush() {}

  /** 테스트에서 가짜 기록을 정리할 때만 사용합니다. 보관 스냅샷/로그인 계정은 건드리지 않습니다. */
  public void deleteAll() {
    lockWrites();
    jdbc.update("UPDATE ERP_SCHEDULES SET defect_id=NULL");
    List<String> order = List.of(
      "estimates",
      "schedules",
      "payments",
      "costs",
      "worklogs",
      "defects",
      "quotes",
      "vendors",
      "settings",
      "members",
      "syncstate",
      "projects"
    );
    var all = findAll();
    for (String collection : order)
      for (var doc : all) if (doc.collection.equals(collection)) delete(doc);
    jdbc.update("DELETE FROM ERP_PHOTOS");
  }

  public void deleteAll(Collection<StoredDocument> docs) {
    for (var doc : docs) delete(doc);
  }

  private StoredDocument document(RelationalStore.RecordData row) {
    var doc = new StoredDocument(row.collection(), row.id());
    doc.updatedAt = row.data().path("updatedAt").asString();
    doc.projectId = row.data().path("projectId").asString(null);
    doc.payload = json.writeValueAsString(row.data());
    doc.revision = row.revision();
    return doc;
  }
}
