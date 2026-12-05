package com.gozip.backend.store;

import static com.gozip.backend.store.RelationalSchema.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.*;

/** DB 독립적인 명시적 컬럼 변환과 입력 검증. SQL 실행 전에 전체 기록을 검사합니다. */
public final class RelationalCodec {

  public record Shape(String kind, String lexeme) {}

  public record Child(
    String table,
    String owner,
    List<Map<String, Object>> rows
  ) {}

  public record Encoded(
    Map<String, Object> columns,
    List<Child> children,
    Map<String, Shape> shapes
  ) {}

  private final JsonMapper json;
  private final Map<String, Shape> shapes = new LinkedHashMap<>();

  public RelationalCodec(JsonMapper json) {
    this.json = json;
  }

  public Encoded encode(String collection, String id, ObjectNode row) {
    shapes.clear();
    require(id.matches("[A-Za-z0-9_-]{1,128}"), "기록 번호를 확인해 주세요.");
    require(
      row.path("id").isString() && id.equals(row.path("id").asString()),
      "기록 번호가 다릅니다."
    );
    require(row.path("updatedAt").isString(), "수정 시각이 필요합니다.");
    time(row.path("updatedAt").asString());
    require(
      row.path("updatedAt").asString().length() <= 40,
      "수정 시각 표기가 너무 깁니다."
    );
    Model model = model(collection);
    List<Field> fields = fields(model, id);
    Set<String> allowed = new HashSet<>(Set.of("id", "updatedAt"));
    fields.forEach(f -> allowed.add(f.json()));
    allowed.addAll(children(collection, id));
    known(row, allowed);
    Map<String, Object> columns = new LinkedHashMap<>();
    for (Field f : model.fields()) columns.put(f.column(), null);
    for (Field f : fields)
      columns.put(f.column(), scalar(row.get(f.json()), f, "/" + f.json()));
    if (columns.containsKey("project_id")) {
      Object project = columns.get("project_id");
      require(
        project == null || project.toString().matches("[A-Za-z0-9_-]{1,128}"),
        "현장 번호를 확인해 주세요."
      );
    }
    for (String link : List.of("quoteId", "defectId", "scheduleId"))
      if (
        row.hasNonNull(link) && !row.path(link).asString("").isEmpty()
      ) require(
        row.path(link).isString() &&
          row.path(link).asString().matches("[A-Za-z0-9_-]{1,128}"),
        "연결 번호를 확인해 주세요."
      );
    if (collection.equals("projects")) require(
      Set.of(
        "상담",
        "견적",
        "미계약",
        "계약",
        "시공중",
        "완료",
        "보류"
      ).contains(row.path("status").asString()),
      "현장 단계를 확인해 주세요."
    );
    if (collection.equals("projects") || collection.equals("schedules")) {
      LocalDate start = (LocalDate) columns.get("start_date"),
        end = (LocalDate) columns.get("end_date");
      require(
        start == null || end == null || !end.isBefore(start),
        "종료일이 시작일보다 빠릅니다."
      );
    }
    List<Child> detail = new ArrayList<>();
    for (String key : children(collection, id)) {
      String path = "/" + key;
      JsonNode value = row.get(key);
      if (key.equals("scheduleId")) {
        scalar(value, SCHEDULE_ID, path);
        continue;
      }
      boolean object = Set.of("gcal", "days", "map").contains(key);
      List<Map<String, Object>> rows = new ArrayList<>();
      if (container(value, path, object)) {
        switch (key) {
          case "items" -> {
            List<Field> itemFields = collection.equals("estimates")
              ? ESTIMATE_ITEM
              : WORKLOG_ITEM;
            for (int i = 0; i < value.size(); i++) {
              JsonNode item = value.get(i);
              require(item.isObject(), "상세 항목은 객체여야 합니다.");
              known(
                item,
                itemFields
                  .stream()
                  .map(Field::json)
                  .collect(java.util.stream.Collectors.toSet())
              );
              Map<String, Object> values = new LinkedHashMap<>();
              values.put("position", i + 1);
              for (Field f : itemFields)
                values.put(
                  f.column(),
                  scalar(item.get(f.json()), f, path + "/" + i + "/" + f.json())
                );
              rows.add(values);
            }
          }
          case "photos" -> {
            for (int i = 0; i < value.size(); i++) {
              JsonNode photo = value.get(i);
              require(photo.isObject(), "사진 참조 형식을 확인해 주세요.");
              known(photo, Set.of("id"));
              require(
                photo.path("id").isString() &&
                  !photo.path("id").asString().isBlank(),
                "사진 ID가 필요합니다."
              );
              String photoId = photo.path("id").asString();
              length(photoId, 256);
              rows.add(
                new LinkedHashMap<>(
                  Map.of("position", i + 1, "photo_id", photoId)
                )
              );
            }
          }
          case "gcal" -> {
            known(
              value,
              CALENDAR.stream()
                .map(Field::json)
                .collect(java.util.stream.Collectors.toSet())
            );
            Map<String, Object> values = new LinkedHashMap<>();
            values.put("id", UUID.randomUUID().toString());
            for (Field f : CALENDAR)
              values.put(
                f.column(),
                scalar(value.get(f.json()), f, path + "/" + f.json())
              );
            rows.add(values);
          }
          case "list" -> {
            Set<String> unique = new HashSet<>();
            for (int i = 0; i < value.size(); i++) {
              JsonNode name = value.get(i);
              require(
                name.isString() && !name.asString().isEmpty(),
                "공종 이름을 확인해 주세요."
              );
              length(name.asString(), 200);
              require(unique.add(name.asString()), "중복된 공종 이름입니다.");
              rows.add(
                new LinkedHashMap<>(
                  Map.of("position", i + 1, "name", name.asString())
                )
              );
            }
          }
          case "days", "map" -> {
            for (String name : value.propertyNames()) {
              JsonNode v = value.get(name);
              require(
                v.isString() && !v.asString().isEmpty(),
                "설정 목록의 값을 확인해 주세요."
              );
              length(v.asString(), key.equals("days") ? 200 : 20);
              if (key.equals("days")) rows.add(
                new LinkedHashMap<>(
                  Map.of("holiday_date", date(name), "name", v.asString())
                )
              );
              else {
                length(name, 128);
                require(!name.isEmpty(), "기존 사용자 번호가 필요합니다.");
                rows.add(
                  new LinkedHashMap<>(
                    Map.of("legacy_member_id", name, "role_name", v.asString())
                  )
                );
              }
            }
          }
          default -> throw new IllegalStateException("정의되지 않은 상세 항목");
        }
      }
      detail.add(
        new Child(table(collection, key), owner(collection, key), rows)
      );
    }
    return new Encoded(columns, detail, new LinkedHashMap<>(shapes));
  }

  private Object scalar(JsonNode node, Field field, String path) {
    if (
      node == null ||
      node.isNull() ||
      (node.isString() && node.asString().isEmpty())
    ) {
      require(!field.required(), "필수 항목을 입력해 주세요: " + field.json());
      shapes.put(
        path,
        new Shape(
          node == null ? "MISSING" : node.isNull() ? "NULL" : "EMPTY",
          null
        )
      );
      return null;
    }
    try {
      return switch (field.kind()) {
        case TEXT, CLOB -> {
          require(
            node.isString(),
            "문자 항목 형식을 확인해 주세요: " + field.json()
          );
          if (field.kind() == Kind.TEXT) length(node.asString(), field.limit());
          yield node.asString();
        }
        case NUMBER, INTEGER -> {
          require(
            node.isNumber() || node.isString(),
            "숫자 항목 형식을 확인해 주세요: " + field.json()
          );
          String raw = node.isString() ? node.asString() : node.toString();
          BigDecimal number = new BigDecimal(raw.trim());
          BigDecimal significant = number.stripTrailingZeros();
          require(
            significant.precision() <= 38 &&
              (number.signum() == 0 ||
                (significant.precision() - significant.scale() <= 126 &&
                  significant.precision() - significant.scale() >= -129)),
            "숫자 정밀도 범위를 넘었습니다."
          );
          if (field.kind() == Kind.INTEGER) {
            int limit = field.limit() == 0 ? 19 : field.limit();
            require(
              significant.scale() <= 0 &&
                number.abs().compareTo(BigDecimal.TEN.pow(limit)) < 0,
              "정수 범위를 확인해 주세요."
            );
          }
          if (node.isString() || !node.isIntegralNumber()) {
            length(raw, 256);
            shapes.put(
              path,
              new Shape(
                node.isString() ? "NUMBER_STRING" : "NUMBER_DECIMAL",
                raw
              )
            );
          }
          yield number;
        }
        case FLAG -> {
          require(
            node.isBoolean(),
            "참/거짓 항목 형식을 확인해 주세요: " + field.json()
          );
          yield node.asBoolean() ? 1 : 0;
        }
        case DATE -> {
          require(node.isString(), "날짜 형식을 확인해 주세요.");
          yield date(node.asString());
        }
        case TIME -> {
          require(node.isString(), "시각 형식을 확인해 주세요.");
          length(node.asString(), 256);
          shapes.put(path, new Shape("LEXEME", node.asString()));
          yield time(node.asString());
        }
      };
    } catch (java.time.DateTimeException | NumberFormatException e) {
      throw new IllegalArgumentException(
        "날짜·시각·숫자 형식을 확인해 주세요: " + field.json()
      );
    }
  }

  private boolean container(JsonNode value, String path, boolean object) {
    if (value == null || value.isNull()) {
      shapes.put(path, new Shape(value == null ? "MISSING" : "NULL", null));
      return false;
    }
    require(
      object ? value.isObject() : value.isArray(),
      "목록·객체 형식을 확인해 주세요: " + path
    );
    if (value.isEmpty()) {
      shapes.put(
        path,
        new Shape(object ? "EMPTY_OBJECT" : "EMPTY_ARRAY", null)
      );
      return false;
    }
    return true;
  }

  public JsonNode decodeScalar(Field field, Object value, Shape shape) {
    if (shape != null) {
      switch (shape.kind()) {
        case "MISSING" -> {
          return null;
        }
        case "NULL" -> {
          return json.nullNode();
        }
        case "EMPTY" -> {
          return json.getNodeFactory().stringNode("");
        }
        case "NUMBER_STRING" -> {
          if (value == null) return json.nullNode();
          String text =
            new BigDecimal(shape.lexeme().trim()).compareTo(
              (BigDecimal) value
            ) == 0
              ? shape.lexeme()
              : ((BigDecimal) value).toPlainString();
          return json.getNodeFactory().stringNode(text);
        }
        case "LEXEME" -> {
          if (value == null) return json.nullNode();
          String text =
            field.kind() == Kind.TIME &&
            !time(shape.lexeme())
              .toInstant()
              .equals(((OffsetDateTime) value).toInstant())
              ? ((OffsetDateTime) value).toInstant().toString()
              : shape.lexeme();
          return json.getNodeFactory().stringNode(text);
        }
        case "NUMBER_DECIMAL" -> {
          return json
            .getNodeFactory()
            .numberNode(
              ((BigDecimal) value).setScale(
                Math.max(
                  ((BigDecimal) value).scale(),
                  new BigDecimal(shape.lexeme()).scale()
                )
              )
            );
        }
        default -> throw new IllegalStateException("잘못된 값 형태입니다.");
      }
    }
    if (value == null) return json.nullNode();
    return switch (field.kind()) {
      case TEXT, CLOB -> json.getNodeFactory().stringNode(value.toString());
      case DATE -> json
        .getNodeFactory()
        .stringNode(((LocalDate) value).toString());
      case TIME -> json
        .getNodeFactory()
        .stringNode(((OffsetDateTime) value).toInstant().toString());
      case FLAG -> json
        .getNodeFactory()
        .booleanNode(((BigDecimal) value).intValueExact() == 1);
      case NUMBER, INTEGER -> {
        BigDecimal number = (BigDecimal) value;
        yield number.stripTrailingZeros().scale() <= 0
          ? json.getNodeFactory().numberNode(number.toBigIntegerExact())
          : json.getNodeFactory().numberNode(number);
      }
    };
  }

  public static String table(String collection, String child) {
    return switch (child) {
      case "items" -> collection.equals("estimates")
        ? "ERP_ESTIMATE_ITEMS"
        : "ERP_WORKLOG_ITEMS";
      case "photos" -> collection.equals("worklogs")
        ? "ERP_WORKLOG_PHOTOS"
        : "ERP_DEFECT_PHOTOS";
      case "gcal" -> "ERP_CALENDAR_LINKS";
      case "list" -> "ERP_TRADES";
      case "days" -> "ERP_HOLIDAYS";
      case "map" -> "ERP_LEGACY_ROLES";
      default -> throw new IllegalArgumentException("없는 상세 항목");
    };
  }

  public static String owner(String collection, String child) {
    if (Set.of("list", "days", "map").contains(child)) return "settings_id";
    return switch (collection) {
      case "estimates" -> "estimate_id";
      case "worklogs" -> "worklog_id";
      case "defects" -> "defect_id";
      case "schedules" -> "schedule_id";
      case "payments" -> "payment_id";
      default -> throw new IllegalArgumentException("없는 상세 소유자");
    };
  }

  private static LocalDate date(String value) {
    require(
      value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"),
      "날짜는 YYYY-MM-DD 형식으로 입력해 주세요."
    );
    LocalDate parsed = LocalDate.parse(value);
    require(parsed.getYear() >= 1, "날짜의 연도를 확인해 주세요.");
    return parsed;
  }

  static OffsetDateTime time(String value) {
    return Instant.parse(value).atOffset(ZoneOffset.UTC);
  }

  private static void length(String text, int max) {
    require(
      text.codePointCount(0, text.length()) <= max,
      "항목의 최대 길이를 넘었습니다."
    );
  }

  private static void known(JsonNode row, Set<String> allowed) {
    for (String key : row.propertyNames())
      require(
        allowed.contains(key),
        "아직 정의되지 않은 필드가 있습니다. 저장 구조를 먼저 확인해 주세요."
      );
  }

  public static void require(boolean condition, String message) {
    if (!condition) throw new IllegalArgumentException(message);
  }
}
