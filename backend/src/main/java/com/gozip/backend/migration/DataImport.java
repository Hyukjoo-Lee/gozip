package com.gozip.backend.migration;

import com.gozip.backend.store.DocumentService;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.flywaydb.core.Flyway;
import tools.jackson.databind.*;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 일괄 이관 전용 CLI. Spring 서버·사용자 생성·변경 이벤트를 실행하지 않습니다. */
public final class DataImport {

  static final JsonMapper JSON = JsonMapper.builder()
    .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
    .build();
  static final Set<String> CHILDREN = Set.of(
    "estimates",
    "costs",
    "schedules",
    "payments",
    "defects",
    "worklogs",
    "quotes"
  );

  public record Row(
    String collection,
    String id,
    String projectId,
    ObjectNode payload
  ) {
    String key() {
      return collection + ":" + id;
    }
  }

  public record Prepared(
    List<Row> rows,
    Map<String, Integer> counts,
    String sha256,
    int filledTimestamps,
    int unassignedQuotes,
    int photoRefs
  ) {}

  public static Prepared prepare(byte[] bytes) throws Exception {
    JsonNode root = JSON.readTree(bytes);
    JsonNode collections = root.path("collections");
    require(
      collections.isObject() && root.path("counts").isObject(),
      "collections·counts가 필요합니다."
    );
    String exportedAt = root.path("exportedAt").asString("");
    Instant.parse(exportedAt);
    Set<String> allowed = new HashSet<>(DocumentService.COLLECTIONS);
    Set<String> actual = new HashSet<>();
    collections.propertyNames().forEach(actual::add);
    require(actual.equals(allowed), "컬렉션 목록이 현재 앱과 다릅니다.");
    List<Row> rows = new ArrayList<>();
    Map<String, Integer> counts = new LinkedHashMap<>();
    Set<String> keys = new HashSet<>();
    int filled = 0,
      unassigned = 0,
      photos = 0;
    for (String collection : DocumentService.COLLECTIONS) {
      JsonNode values = collections.path(collection);
      require(values.isArray(), "컬렉션은 배열이어야 합니다: " + collection);
      require(
        root.path("counts").path(collection).isIntegralNumber() &&
          root.path("counts").path(collection).asInt() == values.size(),
        "컬렉션 건수 불일치: " + collection
      );
      counts.put(collection, values.size());
      for (JsonNode value : values) {
        require(value.isObject(), "기록은 객체여야 합니다.");
        ObjectNode row = (ObjectNode) value.deepCopy();
        String id = row.path("id").asString("");
        require(
          row.path("id").isString() && id.matches("[A-Za-z0-9_-]{1,128}"),
          "기록 번호 형식 오류: " + collection
        );
        require(
          keys.add(collection + ":" + id),
          "파일 안의 중복 ID: " + collection
        );
        String at = row.path("updatedAt").asString("");
        if (at.isEmpty()) {
          row.put("updatedAt", exportedAt);
          filled++;
        } else Instant.parse(at);
        String project = null;
        if (CHILDREN.contains(collection)) {
          project = row.path("projectId").asString("");
          if (collection.equals("quotes") && project.isEmpty()) {
            project = null;
            unassigned++;
          } else require(
            project.matches("[A-Za-z0-9_-]{1,128}"),
            "현장 연결 형식 오류: " + collection
          );
        }
        if (row.has("photos")) {
          require(
            row.get("photos").isArray(),
            "사진 참조는 배열이어야 합니다."
          );
          for (JsonNode photo : row.get("photos")) {
            require(
              photo.isObject() && !photo.path("id").asString("").isBlank(),
              "사진 ID가 없습니다."
            );
            photos++;
          }
        }
        require(
          JSON.writeValueAsBytes(row).length <= 1024 * 1024,
          "1MB를 넘는 기록이 있습니다."
        );
        rows.add(new Row(collection, id, project, row));
      }
    }
    require(
      root.path("total").isIntegralNumber() &&
        root.path("total").asInt() == rows.size(),
      "총 건수 불일치"
    );
    for (Row row : rows) {
      require(
        row.projectId() == null || keys.contains("projects:" + row.projectId()),
        "없는 현장을 참조합니다: " + row.collection()
      );
      checkLink(keys, row, "quoteId", "quotes");
      checkLink(keys, row, "scheduleId", "schedules");
    }
    return new Prepared(
      List.copyOf(rows),
      counts,
      HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(bytes)
      ),
      filled,
      unassigned,
      photos
    );
  }

  private static void checkLink(
    Set<String> keys,
    Row row,
    String field,
    String collection
  ) {
    String id = row.payload().path(field).asString("");
    require(
      id.isEmpty() || keys.contains(collection + ":" + id),
      "없는 관련 기록을 참조합니다: " + row.collection() + "/" + field
    );
  }

  static Map<String, Object> snapshot(Connection db) throws Exception {
    List<Map<String, Object>> records = new ArrayList<>();
    try (
      var statement = db.createStatement();
      var rs = statement.executeQuery(
        "SELECT document_key, collection_name, document_id, project_id, updated_at, payload, revision FROM erp_documents ORDER BY document_key"
      )
    ) {
      while (rs.next()) {
        Map<String, Object> row = new LinkedHashMap<>();
        for (String column : List.of(
          "document_key",
          "collection_name",
          "document_id",
          "project_id",
          "updated_at",
          "payload"
        ))
          row.put(column, rs.getString(column));
        row.put("revision", rs.getLong("revision"));
        records.add(row);
      }
    }
    return Map.of("records", records);
  }

  static int collisions(Connection db, Prepared data) throws Exception {
    Set<String> keys = new HashSet<>();
    for (Row row : data.rows()) keys.add(row.key());
    int count = 0;
    try (
      var s = db.createStatement();
      var rs = s.executeQuery("SELECT document_key FROM erp_documents")
    ) {
      while (rs.next()) if (keys.contains(rs.getString(1))) count++;
    }
    return count;
  }

  public static void apply(
    Connection db,
    Prepared data,
    Path backup
  ) throws Exception {
    require(db.getAutoCommit(), "독립된 트랜잭션 연결이 필요합니다.");
    db.setAutoCommit(false);
    try {
      try (
        var s = db.prepareStatement(
          "SELECT COUNT(*) FROM user_tables WHERE table_name='ERP_STORAGE_STATE'"
        );
        var rs = s.executeQuery()
      ) {
        rs.next();
        if (rs.getInt(1) > 0) try (
          var state = db.createStatement();
          var states = state.executeQuery(
            "SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1 FOR UPDATE"
          )
        ) {
          states.next();
          require(
            !"ACTIVE".equals(states.getString(1)),
            "업무별 테이블 전환 후에는 보관용 JSON 테이블에 입력할 수 없습니다."
          );
        }
      }
      try (var s = db.createStatement()) {
        s.execute("LOCK TABLE erp_documents IN EXCLUSIVE MODE NOWAIT");
      }
      require(
        collisions(db, data) == 0,
        "대상 DB에 같은 ID가 있습니다. 기존 기록은 바꾸지 않습니다."
      );
      writePrivate(
        backup,
        JSON.writeValueAsBytes(
          Map.of(
            "createdAt",
            Instant.now().toString(),
            "sourceSha256",
            data.sha256(),
            "snapshot",
            snapshot(db)
          )
        )
      );
      int before;
      try (
        var s = db.createStatement();
        var rs = s.executeQuery("SELECT COUNT(*) FROM erp_documents")
      ) {
        rs.next();
        before = rs.getInt(1);
      }
      try (
        var insert = db.prepareStatement(
          "INSERT INTO erp_documents (document_key,collection_name,document_id,project_id,updated_at,payload,revision) VALUES (?,?,?,?,?,?,0)"
        )
      ) {
        for (Row row : data.rows()) {
          insert.setString(1, row.key());
          insert.setString(2, row.collection());
          insert.setString(3, row.id());
          insert.setString(4, row.projectId());
          insert.setString(5, row.payload().get("updatedAt").asString());
          String payload = JSON.writeValueAsString(row.payload());
          insert.setCharacterStream(
            6,
            new StringReader(payload),
            payload.length()
          );
          insert.executeUpdate();
        }
      }
      verify(db, data);
      try (
        var s = db.createStatement();
        var rs = s.executeQuery("SELECT COUNT(*) FROM erp_documents")
      ) {
        rs.next();
        require(
          rs.getInt(1) == before + data.rows().size(),
          "입력 후 건수가 다릅니다."
        );
      }
      db.commit();
    } catch (Exception e) {
      db.rollback();
      throw e;
    } finally {
      db.setAutoCommit(true);
    }
  }

  public static void verify(Connection db, Prepared data) throws Exception {
    try (
      var s = db.prepareStatement(
        "SELECT payload, project_id, updated_at FROM erp_documents WHERE document_key=?"
      )
    ) {
      for (Row row : data.rows()) {
        s.setString(1, row.key());
        try (var rs = s.executeQuery()) {
          require(rs.next(), "입력한 기록을 찾을 수 없습니다.");
          require(
            JSON.readTree(rs.getString(1)).equals(row.payload()) &&
              Objects.equals(rs.getString(2), row.projectId()) &&
              rs.getString(3).equals(row.payload().get("updatedAt").asString()),
            "원본과 저장 결과가 다릅니다."
          );
        }
      }
    }
  }

  static void writePrivate(Path path, byte[] content) throws Exception {
    Files.createDirectories(path.toAbsolutePath().getParent());
    if (
      Files.getFileStore(
        path.toAbsolutePath().getParent()
      ).supportsFileAttributeView("posix")
    ) {
      Files.createFile(
        path,
        PosixFilePermissions.asFileAttribute(
          PosixFilePermissions.fromString("rw-------")
        )
      );
    } else Files.createFile(path);
    Files.write(path, content);
  }

  static void require(boolean condition, String message) {
    if (!condition) throw new IllegalArgumentException(message);
  }

  public static void main(String[] args) {
    try {
      run(args);
    } catch (Exception e) {
      // DB 예외에는 입력 본문이 포함될 수 있어 원문은 로그에 남기지 않습니다.
      System.err.println(
        e instanceof IllegalArgumentException
          ? e.getMessage()
          : "이관 실패: " +
              e.getClass().getSimpleName() +
              ". 대상 DB와 보고서 상태를 확인해 주세요."
      );
      System.exit(1);
    }
  }

  static void run(String[] args) throws Exception {
    require(args.length == 3, "파일·보고서 경로·적용 여부가 필요합니다.");
    Prepared data = prepare(Files.readAllBytes(Path.of(args[0])));
    boolean apply = Boolean.parseBoolean(args[2]);
    String url = System.getenv("DB_URL"),
      user = System.getenv("DB_USERNAME"),
      password = System.getenv("DB_PASSWORD");
    require(
      url != null &&
        url.matches("jdbc:oracle:thin:@//127\\.0\\.0\\.1:[0-9]+/FREEPDB1") &&
        "GOZIP_DEV".equals(user),
      "로컬 GOZIP_DEV에만 이관할 수 있습니다."
    );
    try (Connection db = DriverManager.getConnection(url, user, password)) {
      int collisionCount;
      boolean tableExists;
      try (
        var s = db.prepareStatement(
          "SELECT COUNT(*) FROM user_tables WHERE table_name='ERP_DOCUMENTS'"
        );
        var rs = s.executeQuery()
      ) {
        rs.next();
        tableExists = rs.getInt(1) == 1;
      }
      collisionCount = tableExists ? collisions(db, data) : 0;
      require(
        collisionCount == 0,
        "ID 충돌 " +
          collisionCount +
          "건: 기존 기록을 변경하지 않고 중단합니다."
      );
      Path report = Path.of(args[1]);
      writePrivate(
        report,
        JSON.writeValueAsBytes(
          Map.of("mode", "pending", "sourceSha256", data.sha256())
        )
      );
      if (apply) {
        Flyway.configure()
          .dataSource(url, user, password)
          .locations("classpath:db/migration/oracle")
          .cleanDisabled(true)
          .baselineOnMigrate(false)
          .load()
          .migrate();
        apply(db, data, Path.of(report + ".backup.json"));
      }
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("mode", apply ? "applied" : "checked");
      result.put("schema", user);
      result.put("sourceSha256", data.sha256());
      result.put("total", data.rows().size());
      result.put("counts", data.counts());
      result.put("filledTimestamps", data.filledTimestamps());
      result.put("unassignedQuotes", data.unassignedQuotes());
      result.put("photoReferencesOnly", data.photoRefs());
      result.put("photoFilesImported", 0);
      result.put("tableExistsBefore", tableExists);
      try {
        Files.write(report, JSON.writeValueAsBytes(result));
      } catch (Exception failure) {
        throw new IllegalArgumentException(
          apply
            ? "DB 입력은 커밋됐지만 보고서 갱신에 실패했습니다. 재이관하지 말고 DB를 확인해 주세요."
            : "DB는 변경하지 않았으며 보고서 갱신에 실패했습니다."
        );
      }
      System.out.println(JSON.writeValueAsString(result));
    }
  }
}
