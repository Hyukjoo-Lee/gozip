package com.gozip.backend.migration;

import static com.gozip.backend.store.RelationalCodec.require;

import com.gozip.backend.store.*;
import com.gozip.backend.store.RelationalStore.RecordData;
import java.nio.file.*;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.flywaydb.core.Flyway;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** 최신 ERP_DOCUMENTS를 업무 테이블로 변환. 검사 → 비공개 백업 → 트랜잭션 입력 → 전체 대조. */
public final class RelationalMigration {

  public static List<RecordData> source(Connection db) throws SQLException {
    var store = new RelationalStore(db, DataImport.JSON);
    List<RecordData> result = new ArrayList<>();
    for (var row : store.query(
      "SELECT * FROM ERP_DOCUMENTS ORDER BY document_key"
    )) {
      String collection = (String) row.get("collection_name"),
        id = (String) row.get("document_id");
      ObjectNode data = (ObjectNode) DataImport.JSON.readTree(
        (String) row.get("payload")
      );
      require(
        Objects.equals(row.get("document_key"), collection + ":" + id) &&
          Objects.equals(data.path("id").asString(), id) &&
          Objects.equals(
            data.path("updatedAt").asString(),
            row.get("updated_at")
          ),
        "기존 본문과 공통 메타데이터가 다릅니다."
      );
      String project = data.path("projectId").asString(null);
      if ("".equals(project)) project = null;
      require(
        Objects.equals(project, row.get("project_id")),
        "기존 현장 연결 메타데이터가 다릅니다."
      );
      result.add(
        new RecordData(
          collection,
          id,
          data,
          ((java.math.BigDecimal) row.get("revision")).longValueExact()
        )
      );
    }
    return result;
  }

  public static void validate(List<RecordData> records) {
    Map<String, RecordData> byKey = new HashMap<>();
    for (var row : records) {
      require(byKey.put(row.key(), row) == null, "중복 기록입니다.");
      require(row.revision() >= 0, "수정 버전이 음수입니다.");
      try {
        new RelationalCodec(DataImport.JSON).encode(
          row.collection(),
          row.id(),
          row.data()
        );
      } catch (IllegalArgumentException failure) {
        throw new IllegalArgumentException(
          row.collection() + ": " + failure.getMessage()
        );
      }
    }
    for (var row : records) {
      String project = row.data().path("projectId").asString("");
      if (!project.isEmpty()) require(
        byKey.containsKey("projects:" + project),
        "없는 현장 연결이 있습니다."
      );
      String quote = row.data().path("quoteId").asString("");
      if (!quote.isEmpty()) require(
        byKey.containsKey("quotes:" + quote),
        "없는 자동 견적 연결이 있습니다."
      );
      if (row.collection().equals("schedules")) link(
        byKey,
        row,
        "defectId",
        "defects",
        "scheduleId"
      );
      if (row.collection().equals("defects")) link(
        byKey,
        row,
        "scheduleId",
        "schedules",
        "defectId"
      );
    }
  }

  private static void link(
    Map<String, RecordData> records,
    RecordData row,
    String field,
    String collection,
    String inverse
  ) {
    String id = row.data().path(field).asString("");
    if (id.isEmpty()) return;
    RecordData other = records.get(collection + ":" + id);
    require(
      other != null &&
        other.data().path(inverse).asString("").equals(row.id()) &&
        other
          .data()
          .path("projectId")
          .asString()
          .equals(row.data().path("projectId").asString()),
      "하자·방문 공정의 양방향 연결 또는 현장이 다릅니다."
    );
  }

  public static String hash(List<RecordData> records) throws Exception {
    return HexFormat.of().formatHex(
      MessageDigest.getInstance("SHA-256").digest(
        DataImport.JSON.writeValueAsBytes(
          records
            .stream()
            .sorted(Comparator.comparing(RecordData::key))
            .toList()
        )
      )
    );
  }

  public static void verify(
    List<RecordData> original,
    List<RecordData> restored
  ) {
    require(original.size() == restored.size(), "전체 건수가 다릅니다.");
    Map<String, RecordData> index = new HashMap<>();
    for (var row : restored) index.put(row.key(), row);
    for (var row : original) {
      var other = index.get(row.key());
      require(
        other != null &&
          other.revision() == row.revision() &&
          same(row.data(), other.data()),
        "원본 대조 실패: " +
          row.collection() +
          " (개인정보는 출력하지 않습니다)"
      );
    }
  }

  public static boolean same(JsonNode a, JsonNode b) {
    if (a == null || b == null) return a == b;
    if (a.isNumber() && b.isNumber()) return (
      a.decimalValue().compareTo(b.decimalValue()) == 0
    );
    if (a.isObject() && b.isObject()) {
      if (!a.propertyNames().equals(b.propertyNames())) return false;
      for (String key : a.propertyNames())
        if (!same(a.get(key), b.get(key))) return false;
      return true;
    }
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (
        !same(a.get(i), b.get(i))
      ) return false;
      return true;
    }
    return a.equals(b);
  }

  /** 백업 해시와 잠근 최신 원본이 같아야 진행. 실패하면 업무 행/전환 표시 모두 롤백합니다. */
  static Map<String, Integer> apply(
    Connection db,
    String expectedHash,
    Runnable beforeVerify
  ) throws Exception {
    require(db.getAutoCommit(), "독립 트랜잭션 연결이 필요합니다.");
    db.setAutoCommit(false);
    try {
      var store = new RelationalStore(db, DataImport.JSON);
      var state = store.query(
        "SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1 FOR UPDATE"
      );
      require(
        state.getFirst().get("storage_state").equals("PENDING"),
        "이미 활성화된 저장소입니다. 재변환하지 않습니다."
      );
      store.execute("LOCK TABLE ERP_DOCUMENTS IN EXCLUSIVE MODE NOWAIT");
      var original = source(db);
      validate(original);
      require(
        expectedHash.equals(hash(original)),
        "백업 후 기록이 바뀌었습니다. 서버 입력 중지 후 다시 검사해 주세요."
      );
      var accounts = store.query(
        "SELECT * FROM ERP_ACCOUNTS ORDER BY account_id"
      );
      for (var model : RelationalSchema.MODELS)
        require(
          (
            (java.math.BigDecimal) store
              .query("SELECT COUNT(*) n FROM " + model.table())
              .getFirst()
              .get("n")
          ).signum() == 0,
          "대상 업무 테이블이 비어 있지 않습니다."
        );
      require(
        store.query("SELECT record_key FROM ERP_RECORDS").isEmpty(),
        "대상 공통 기록이 이미 있습니다."
      );
      List<String> order = RelationalSchema.MODELS.stream()
        .map(RelationalSchema.Model::collection)
        .toList();
      for (String collection : order)
        for (var row : original)
          if (row.collection().equals(collection)) store.write(row, null);
      beforeVerify.run();
      verify(original, store.readAll());
      require(
        expectedHash.equals(hash(source(db))),
        "변환 중 원본이 바뀌었습니다."
      );
      require(
        accounts.equals(
          store.query("SELECT * FROM ERP_ACCOUNTS ORDER BY account_id")
        ),
        "로그인 계정이 바뀌었습니다."
      );
      Map<String, Integer> counts = new LinkedHashMap<>();
      for (var row : store.query(
        "SELECT table_name FROM user_tables WHERE table_name LIKE 'ERP_%' ORDER BY table_name"
      )) {
        String table = (String) row.get("table_name");
        counts.put(
          table,
          (
            (java.math.BigDecimal) store
              .query("SELECT COUNT(*) n FROM " + table)
              .getFirst()
              .get("n")
          ).intValueExact()
        );
      }
      store.execute(
        "UPDATE ERP_STORAGE_STATE SET storage_state='ACTIVE',source_sha256=?,source_count=?,converted_at=SYSTIMESTAMP,generation=generation+1 WHERE id=1",
        expectedHash,
        original.size()
      );
      db.commit();
      return counts;
    } catch (Exception failure) {
      db.rollback();
      throw failure;
    } finally {
      db.setAutoCommit(true);
    }
  }

  public static void main(String[] args) {
    try {
      run(args);
    } catch (Exception e) {
      System.err.println(
        e instanceof IllegalArgumentException
          ? e.getMessage()
          : "업무 테이블 변환 실패: " +
              e.getClass().getSimpleName() +
              ". 보고서와 DB 상태를 확인해 주세요."
      );
      System.exit(1);
    }
  }

  static void run(String[] args) throws Exception {
    require(args.length == 2, "보고서 경로·적용 여부가 필요합니다.");
    String url = System.getenv("DB_URL"),
      user = System.getenv("DB_USERNAME"),
      password = System.getenv("DB_PASSWORD");
    require(
      url != null &&
        url.matches("jdbc:oracle:thin:@//127\\.0\\.0\\.1:[0-9]+/FREEPDB1") &&
        "GOZIP_DEV".equals(user),
      "이 도구는 로컬 GOZIP_DEV 전용입니다."
    );
    Path report = Path.of(args[0]);
    boolean apply = Boolean.parseBoolean(args[1]);
    try (var db = DriverManager.getConnection(url, user, password)) {
      var records = source(db);
      validate(records);
      String hash = hash(records);
      Map<String, Object> summary = new LinkedHashMap<>();
      summary.put("mode", "checked");
      summary.put("sourceSha256", hash);
      summary.put("sourceCount", records.size());
      var store = new RelationalStore(db, DataImport.JSON);
      boolean created = !store
        .query(
          "SELECT table_name FROM user_tables WHERE table_name='ERP_STORAGE_STATE'"
        )
        .isEmpty();
      if (created) require(
        !store
          .query("SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1")
          .getFirst()
          .get("storage_state")
          .equals("ACTIVE"),
        "이미 전환 완료된 저장소입니다. 재변환하지 않습니다."
      );
      DataImport.writePrivate(
        report,
        DataImport.JSON.writeValueAsBytes(summary)
      );
      if (apply) {
        Path backup = Path.of(report + ".backup.json");
        DataImport.writePrivate(
          backup,
          DataImport.JSON.writeValueAsBytes(
            Map.of(
              "createdAt",
              Instant.now().toString(),
              "sourceSha256",
              hash,
              "documents",
              DataImport.snapshot(db),
              "accounts",
              store.query("SELECT * FROM ERP_ACCOUNTS ORDER BY account_id")
            )
          )
        );
        require(
          hash.equals(hash(source(db))),
          "백업 중 기록이 바뀌었습니다. 입력 중지 후 다시 검사해 주세요."
        );
        System.out.println(
          "원본·계정 백업 완료. 스키마 생성 후 전체 변환과 원본 대조를 진행합니다."
        );
        Flyway.configure()
          .dataSource(url, user, password)
          .locations("classpath:db/migration/oracle")
          .cleanDisabled(true)
          .baselineOnMigrate(false)
          .load()
          .migrate();
        summary.put("tables", apply(db, hash, () -> {}));
        summary.put("mode", "applied");
        summary.put("backup", backup.toString());
      }
      try {
        Files.write(report, DataImport.JSON.writeValueAsBytes(summary));
      } catch (Exception failure) {
        throw new IllegalArgumentException(
          "보고서 갱신 실패. DB 전환 상태를 확인한 뒤 처리하고 재변환하지 마세요."
        );
      }
      System.out.println(DataImport.JSON.writeValueAsString(summary));
    }
  }

  private RelationalMigration() {}
}
