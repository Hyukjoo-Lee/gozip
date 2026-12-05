package com.gozip.backend.store;

import static com.gozip.backend.store.RelationalCodec.*;
import static com.gozip.backend.store.RelationalSchema.*;

import java.io.StringReader;
import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.*;

/** API와 이관 도구가 함께 쓰는 Oracle 업무 저장소. JSON 본문을 저장하는 SQL은 없습니다. */
public final class RelationalStore {

  public record RecordData(
    String collection,
    String id,
    ObjectNode data,
    long revision
  ) {
    public String key() {
      return collection + ":" + id;
    }
  }

  private final Connection db;
  private final JsonMapper json;

  public RelationalStore(Connection db, JsonMapper json) {
    this.db = db;
    this.json = json;
  }

  public List<RecordData> readAll() throws SQLException {
    return consistent(null);
  }

  public Optional<RecordData> find(String key) throws SQLException {
    return consistent(key).stream().findFirst();
  }

  private List<RecordData> consistent(String key) throws SQLException {
    for (int attempt = 0; attempt < 4; attempt++) {
      long before = generation();
      Reader reader = new Reader(key == null);
      var metadata = query(
        "SELECT * FROM ERP_RECORDS" +
          (key == null ? " ORDER BY record_key" : " WHERE record_key = ?"),
        key == null ? new Object[0] : new Object[] { key }
      );
      List<RecordData> result = new ArrayList<>();
      for (Map<String, Object> meta : metadata) result.add(reader.read(meta));
      if (before == generation()) return result;
    }
    throw new org.springframework.dao.OptimisticLockingFailureException(
      "조회 중 기록이 바뀌었습니다."
    );
  }

  private long generation() throws SQLException {
    return (
      (BigDecimal) query(
        "SELECT generation FROM ERP_STORAGE_STATE WHERE id = 1"
      )
        .getFirst()
        .get("generation")
    ).longValueExact();
  }

  /** expectedRevision=null은 새 행. 이관은 전달받은 revision을 그대로 삽입합니다. */
  public long write(
    RecordData record,
    Long expectedRevision
  ) throws SQLException {
    var encoded = new RelationalCodec(json).encode(
      record.collection,
      record.id,
      record.data
    );
    Model model = model(record.collection);
    String iso = record.data.path("updatedAt").asString();
    long next =
      expectedRevision == null
        ? record.revision
        : Math.addExact(expectedRevision, 1);
    if (expectedRevision == null) {
      insert(
        "ERP_RECORDS",
        new LinkedHashMap<>(
          Map.of(
            "record_key",
            record.key(),
            "collection_name",
            record.collection,
            "record_id",
            record.id,
            "updated_at",
            time(iso),
            "updated_at_iso",
            iso,
            "revision",
            next
          )
        )
      );
      Map<String, Object> root = new LinkedHashMap<>();
      root.put("id", record.id);
      root.put("record_key", record.key());
      root.putAll(encoded.columns());
      insert(model.table(), root);
    } else {
      int changed = execute(
        "UPDATE ERP_RECORDS SET updated_at=?, updated_at_iso=?, revision=? WHERE record_key=? AND revision=?",
        time(iso),
        iso,
        next,
        record.key(),
        expectedRevision
      );
      if (
        changed != 1
      ) throw new org.springframework.dao.OptimisticLockingFailureException(
        "수정 버전이 다릅니다."
      );
      String assignments = String.join(
        ",",
        encoded
          .columns()
          .keySet()
          .stream()
          .map(c -> c + "=?")
          .toList()
      );
      List<Object> values = new ArrayList<>(encoded.columns().values());
      values.add(record.id);
      require(
        execute(
          "UPDATE " + model.table() + " SET " + assignments + " WHERE id=?",
          values.toArray()
        ) == 1,
        "업무 행이 없습니다."
      );
      clearChildren(record.collection, record.id);
      execute("DELETE FROM ERP_VALUE_SHAPES WHERE record_key=?", record.key());
    }
    if (Set.of("costs", "schedules").contains(record.collection)) {
      String field = record.collection.equals("costs")
        ? "vendor_name"
        : "team_name";
      Object name = encoded.columns().get(field);
      List<Map<String, Object>> matches =
        name == null
          ? List.of()
          : query("SELECT id FROM ERP_VENDORS WHERE name=?", name);
      execute(
        "UPDATE " + model.table() + " SET vendor_id=? WHERE id=?",
        matches.size() == 1 ? matches.getFirst().get("id") : null,
        record.id
      );
    }
    if (record.collection.equals("worklogs")) {
      String author = record.data.path("author").asString("");
      var matches = query(
        "SELECT account_id FROM ERP_ACCOUNTS WHERE account_id=?",
        author
      );
      execute(
        "UPDATE ERP_WORKLOGS SET author_account_id=? WHERE id=?",
        matches.isEmpty() ? null : author,
        record.id
      );
    }
    for (Child child : encoded.children()) {
      for (Map<String, Object> values : child.rows()) {
        if (child.table().endsWith("_PHOTOS")) {
          execute(
            "MERGE INTO ERP_PHOTOS p USING (SELECT ? id FROM dual) s ON (p.id=s.id) WHEN NOT MATCHED THEN INSERT (id,storage_state) VALUES (s.id,'MISSING')",
            values.get("photo_id")
          );
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put(child.owner(), record.id);
        row.putAll(values);
        insert(child.table(), row);
      }
    }
    for (var entry : encoded.shapes().entrySet()) {
      execute(
        "INSERT INTO ERP_VALUE_SHAPES (record_key,json_path,value_kind,original_lexeme) VALUES (?,?,?,?)",
        record.key(),
        entry.getKey(),
        entry.getValue().kind(),
        entry.getValue().lexeme()
      );
    }
    return next;
  }

  public void delete(String collection, String id) throws SQLException {
    clearChildren(collection, id);
    if (collection.equals("vendors")) {
      execute("UPDATE ERP_COSTS SET vendor_id=NULL WHERE vendor_id=?", id);
      execute("UPDATE ERP_SCHEDULES SET vendor_id=NULL WHERE vendor_id=?", id);
    }
    execute("DELETE FROM " + model(collection).table() + " WHERE id=?", id);
    execute(
      "DELETE FROM ERP_VALUE_SHAPES WHERE record_key=?",
      collection + ":" + id
    );
    execute(
      "DELETE FROM ERP_RECORDS WHERE record_key=?",
      collection + ":" + id
    );
  }

  private void clearChildren(String collection, String id) throws SQLException {
    // 설정 문서 종류에 관계없이 잔여 하위 값도 정리합니다.
    Set<String> keys = collection.equals("settings")
      ? Set.of("list", "days", "map")
      : children(collection, id);
    for (String key : keys)
      if (!key.equals("scheduleId")) execute(
        "DELETE FROM " +
          table(collection, key) +
          " WHERE " +
          owner(collection, key) +
          "=?",
        id
      );
  }

  private final class Reader {

    final boolean bulk;
    final Map<String, List<Map<String, Object>>> cache = new HashMap<>();

    Reader(boolean bulk) {
      this.bulk = bulk;
    }

    List<Map<String, Object>> rows(
      String table,
      String column,
      String id
    ) throws SQLException {
      if (!bulk) return query(
        "SELECT * FROM " + table + " WHERE " + column + "=?",
        id
      );
      if (!cache.containsKey(table)) cache.put(
        table,
        query("SELECT * FROM " + table)
      );
      return cache
        .get(table)
        .stream()
        .filter(r -> Objects.equals(r.get(column), id))
        .toList();
    }

    RecordData read(Map<String, Object> meta) throws SQLException {
      String collection = (String) meta.get("collection_name"),
        id = (String) meta.get("record_id"),
        key = (String) meta.get("record_key");
      Model model = model(collection);
      var roots = rows(model.table(), "id", id);
      if (roots.size() != 1) throw new IllegalStateException(
        "공통 기록과 업무 행이 다릅니다."
      );
      Map<String, Object> root = roots.getFirst();
      Map<String, Shape> shapes = new HashMap<>();
      for (var shape : rows("ERP_VALUE_SHAPES", "record_key", key))
        shapes.put(
          (String) shape.get("json_path"),
          new Shape(
            (String) shape.get("value_kind"),
            (String) shape.get("original_lexeme")
          )
        );
      ObjectNode result = json
        .createObjectNode()
        .put("id", id)
        .put("updatedAt", (String) meta.get("updated_at_iso"));
      fields(result, RelationalSchema.fields(model, id), root, shapes, "");
      for (String child : children(collection, id)) {
        String path = "/" + child;
        if (child.equals("scheduleId")) {
          var schedules = rows("ERP_SCHEDULES", "defect_id", id);
          Object value = schedules.isEmpty()
            ? null
            : schedules.getFirst().get("id");
          // 실제 연결은 예전 빈값 형태보다 우선합니다.
          put(
            result,
            child,
            new RelationalCodec(json).decodeScalar(
              SCHEDULE_ID,
              value,
              value == null ? shapes.get(path) : null
            )
          );
          continue;
        }
        Shape shape = shapes.get(path);
        if (shape != null) {
          switch (shape.kind()) {
            case "MISSING" -> {
              continue;
            }
            case "NULL" -> {
              result.putNull(child);
              continue;
            }
            case "EMPTY_OBJECT" -> {
              result.putObject(child);
              continue;
            }
            case "EMPTY_ARRAY" -> {
              result.putArray(child);
              continue;
            }
            default -> throw new IllegalStateException(
              "잘못된 컨테이너 형태입니다."
            );
          }
        }
        var detail = new ArrayList<>(
          rows(table(collection, child), owner(collection, child), id)
        );
        if (Set.of("items", "photos", "list").contains(child)) detail.sort(
          Comparator.comparing(r -> (BigDecimal) r.get("position"))
        );
        switch (child) {
          case "items" -> {
            ArrayNode array = result.putArray(child);
            List<Field> definitions = collection.equals("estimates")
              ? ESTIMATE_ITEM
              : WORKLOG_ITEM;
            for (int i = 0; i < detail.size(); i++) fields(
              array.addObject(),
              definitions,
              detail.get(i),
              shapes,
              path + "/" + i
            );
          }
          case "photos" -> {
            ArrayNode array = result.putArray(child);
            for (var photo : detail)
              array.addObject().put("id", (String) photo.get("photo_id"));
          }
          case "gcal" -> {
            require(detail.size() == 1, "캘린더 연결 행이 없습니다.");
            fields(
              result.putObject(child),
              CALENDAR,
              detail.getFirst(),
              shapes,
              path
            );
          }
          case "list" -> {
            ArrayNode array = result.putArray(child);
            for (var trade : detail) array.add((String) trade.get("name"));
          }
          case "days" -> {
            ObjectNode map = result.putObject(child);
            for (var day : detail)
              map.put(
                day.get("holiday_date").toString(),
                (String) day.get("name")
              );
          }
          case "map" -> {
            ObjectNode map = result.putObject(child);
            for (var role : detail)
              map.put(
                (String) role.get("legacy_member_id"),
                (String) role.get("role_name")
              );
          }
          default -> throw new IllegalStateException("없는 상세 항목");
        }
      }
      return new RecordData(
        collection,
        id,
        result,
        ((BigDecimal) meta.get("revision")).longValueExact()
      );
    }

    void fields(
      ObjectNode out,
      List<Field> fields,
      Map<String, Object> values,
      Map<String, Shape> shapes,
      String prefix
    ) {
      var codec = new RelationalCodec(json);
      for (Field field : fields)
        put(
          out,
          field.json(),
          codec.decodeScalar(
            field,
            values.get(field.column()),
            shapes.get(prefix + "/" + field.json())
          )
        );
    }
  }

  private static void put(ObjectNode object, String key, JsonNode value) {
    if (value != null) object.set(key, value);
  }

  public List<Map<String, Object>> query(
    String sql,
    Object... args
  ) throws SQLException {
    try (var s = db.prepareStatement(sql)) {
      bind(s, args);
      try (var rs = s.executeQuery()) {
        List<Map<String, Object>> result = new ArrayList<>();
        var metadata = rs.getMetaData();
        while (rs.next()) {
          Map<String, Object> row = new LinkedHashMap<>();
          for (int i = 1; i <= metadata.getColumnCount(); i++) {
            String type = metadata
              .getColumnTypeName(i)
              .toUpperCase(Locale.ROOT);
            Object value;
            if (type.contains("TIME ZONE")) value = rs.getObject(
              i,
              OffsetDateTime.class
            );
            else if (type.equals("DATE")) {
              var date = rs.getDate(i);
              value = date == null ? null : date.toLocalDate();
            } else if (type.equals("CLOB") || type.contains("CHAR")) value =
              rs.getString(i);
            else if (type.equals("NUMBER")) value = rs.getBigDecimal(i);
            else value = rs.getObject(i);
            row.put(metadata.getColumnLabel(i).toLowerCase(Locale.ROOT), value);
          }
          result.add(row);
        }
        return result;
      }
    }
  }

  public int execute(String sql, Object... args) throws SQLException {
    try (var s = db.prepareStatement(sql)) {
      bind(s, args);
      return s.executeUpdate();
    }
  }

  private void insert(
    String table,
    Map<String, Object> values
  ) throws SQLException {
    execute(
      "INSERT INTO " +
        table +
        " (" +
        String.join(",", values.keySet()) +
        ") VALUES (" +
        String.join(",", Collections.nCopies(values.size(), "?")) +
        ")",
      values.values().toArray()
    );
  }

  private static void bind(
    PreparedStatement statement,
    Object[] args
  ) throws SQLException {
    for (int i = 0; i < args.length; i++) {
      Object value = args[i];
      int index = i + 1;
      if (
        value instanceof String text && text.length() > 1000
      ) statement.setCharacterStream(
        index,
        new StringReader(text),
        text.length()
      );
      else if (value instanceof LocalDate date) statement.setDate(
        index,
        java.sql.Date.valueOf(date)
      );
      else if (value instanceof OffsetDateTime date) statement.setObject(
        index,
        date,
        Types.TIMESTAMP_WITH_TIMEZONE
      );
      else statement.setObject(index, value);
    }
  }
}
