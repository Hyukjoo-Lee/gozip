package com.gozip.backend.store;

import java.util.*;

/** JSON 필드와 업무 컬럼 사이의 허용 목록. 사용자 입력은 SQL 식별자로 쓰지 않습니다. */
public final class RelationalSchema {

  public enum Kind {
    TEXT,
    CLOB,
    NUMBER,
    INTEGER,
    FLAG,
    DATE,
    TIME,
  }

  public record Field(
    String json,
    String column,
    Kind kind,
    int limit,
    boolean required
  ) {}

  public record Model(String collection, String table, List<Field> fields) {}

  private static Field text(String json, String column, int limit) {
    return new Field(json, column, Kind.TEXT, limit, false);
  }

  private static Field required(String json, String column, int limit) {
    return new Field(json, column, Kind.TEXT, limit, true);
  }

  private static Field f(String json, String column, Kind kind) {
    return new Field(json, column, kind, 0, false);
  }

  private static Model m(String collection, String table, Field... fields) {
    return new Model(collection, table, List.of(fields));
  }

  public static final List<Model> MODELS = List.of(
    m(
      "projects",
      "ERP_PROJECTS",
      required("name", "name", 200),
      text("client", "client_name", 200),
      text("phone", "phone", 50),
      text("address", "address", 1000),
      f("area", "area", Kind.NUMBER),
      required("status", "status", 20),
      f("start", "start_date", Kind.DATE),
      f("end", "end_date", Kind.DATE),
      f("startTbd", "start_tbd", Kind.FLAG),
      f("contract", "contract_amount", Kind.NUMBER),
      text("calKey", "calendar_key", 200),
      f("memo", "memo", Kind.CLOB)
    ),
    m(
      "vendors",
      "ERP_VENDORS",
      required("name", "name", 200),
      text("trade", "trade_name", 200),
      text("phone", "phone", 50),
      text("owner", "owner_name", 200),
      text("account", "account_memo", 1000),
      f("memo", "memo", Kind.CLOB)
    ),
    m(
      "quotes",
      "ERP_QUOTES",
      text("projectId", "project_id", 128),
      text("name", "name", 200),
      text("client", "client_name", 200),
      text("site", "site_name", 200),
      text("apt", "apartment_name", 200),
      f("py", "area_py", Kind.NUMBER),
      f("baths", "bath_count", Kind.NUMBER),
      text("etype", "estimate_type", 50),
      text("kind", "quote_kind", 50),
      f("direct", "direct_amount", Kind.NUMBER),
      f("grand", "grand_amount", Kind.NUMBER),
      f("draft", "is_draft", Kind.FLAG),
      f("createdAt", "created_at_ms", Kind.INTEGER),
      f("savedAt", "saved_at_ms", Kind.INTEGER),
      text("by", "author_legacy_id", 128),
      text("editBy", "editor_legacy_id", 128),
      f("state", "state_text", Kind.CLOB),
      f("mp", "template_text", Kind.CLOB)
    ),
    m(
      "estimates",
      "ERP_ESTIMATES",
      required("projectId", "project_id", 128),
      text("title", "title", 200),
      f("date", "estimate_date", Kind.DATE),
      text("status", "status", 20),
      f("marginRate", "margin_rate", Kind.NUMBER),
      f("vat", "vat_enabled", Kind.FLAG),
      f("roundDown", "round_down", Kind.FLAG),
      f("roundUnit", "round_unit", Kind.NUMBER),
      text("quoteId", "quote_id", 128),
      text("etype", "estimate_type", 50),
      f("quoteGrand", "quote_grand_amount", Kind.NUMBER)
    ),
    m(
      "costs",
      "ERP_COSTS",
      required("projectId", "project_id", 128),
      f("date", "cost_date", Kind.DATE),
      text("trade", "trade_name", 200),
      text("type", "cost_type", 20),
      text("status", "status", 20),
      text("item", "item", 500),
      text("vendor", "vendor_name", 200),
      f("amount", "amount", Kind.NUMBER),
      f("memo", "memo", Kind.CLOB)
    ),
    m(
      "defects",
      "ERP_DEFECTS",
      required("projectId", "project_id", 128),
      f("date", "reported_date", Kind.DATE),
      text("status", "status", 20),
      text("reporter", "reporter", 200),
      text("phone", "phone", 50),
      text("location", "location", 200),
      text("trade", "trade_name", 200),
      f("content", "content", Kind.CLOB),
      text("team", "team_name", 200),
      f("visitDate", "visit_date", Kind.DATE),
      text("charge", "charge_type", 30),
      f("cost", "cost_amount", Kind.NUMBER),
      f("doneDate", "done_date", Kind.DATE),
      f("addSchedule", "add_schedule", Kind.FLAG),
      f("memo", "memo", Kind.CLOB)
    ),
    m(
      "schedules",
      "ERP_SCHEDULES",
      required("projectId", "project_id", 128),
      text("trade", "trade_name", 200),
      text("team", "team_name", 200),
      f("start", "start_date", Kind.DATE),
      f("end", "end_date", Kind.DATE),
      f("workers", "workers", Kind.NUMBER),
      f("wage", "wage", Kind.NUMBER),
      f("days", "work_days", Kind.NUMBER),
      f("memo", "memo", Kind.CLOB),
      new Field("order", "sort_order", Kind.INTEGER, 10, false),
      text("defectId", "defect_id", 128),
      f("trashed", "trashed", Kind.FLAG),
      f("trashedAt", "trashed_at", Kind.TIME)
    ),
    m(
      "payments",
      "ERP_PAYMENTS",
      required("projectId", "project_id", 128),
      text("stage", "stage_name", 50),
      f("amount", "amount", Kind.NUMBER),
      f("due", "due_date", Kind.DATE),
      f("paid", "paid", Kind.FLAG),
      f("paidDate", "paid_date", Kind.DATE),
      f("memo", "memo", Kind.CLOB)
    ),
    m(
      "worklogs",
      "ERP_WORKLOGS",
      required("projectId", "project_id", 128),
      f("date", "work_date", Kind.DATE),
      text("weather", "weather", 50),
      f("work", "work_text", Kind.CLOB),
      f("issue", "issue_text", Kind.CLOB),
      f("workers", "workers", Kind.NUMBER),
      text("crew", "crew_text", 1000),
      text("author", "author_ref", 128)
    ),
    m(
      "settings",
      "ERP_SETTINGS",
      text("calendarId", "calendar_id", 512),
      text("calendarName", "calendar_name", 200),
      f("auto", "auto_sync", Kind.FLAG),
      f("schedules", "sync_schedules", Kind.FLAG),
      f("payments", "sync_payments", Kind.FLAG),
      f("lastSync", "last_sync_at", Kind.TIME),
      f("useLabor", "use_labor", Kind.FLAG),
      text("source", "holiday_source", 1000),
      f("fetchedAt", "fetched_date", Kind.DATE)
    ),
    m(
      "members",
      "ERP_LEGACY_MEMBERS",
      f("firstSeen", "first_seen", Kind.DATE),
      f("lastSeen", "last_seen", Kind.DATE)
    ),
    m("syncstate", "ERP_SYNCSTATE", f("lastSync", "last_sync_at", Kind.TIME))
  );
  public static final List<Field> ESTIMATE_ITEM = List.of(
    text("trade", "trade_name", 200),
    text("name", "name", 500),
    text("spec", "spec", 1000),
    text("unit", "unit", 50),
    f("qty", "qty", Kind.NUMBER),
    f("price", "unit_price", Kind.NUMBER)
  );
  public static final List<Field> WORKLOG_ITEM = List.of(
    text("trade", "trade_name", 200),
    text("team", "team_name", 200),
    f("workers", "workers", Kind.NUMBER),
    f("work", "work_text", Kind.CLOB)
  );
  public static final List<Field> CALENDAR = List.of(
    text("eventId", "event_id", 512),
    text("calendarId", "calendar_id", 512),
    f("hash", "content_hash", Kind.CLOB),
    f("gUpdated", "google_updated_at", Kind.TIME),
    f("imported", "imported", Kind.FLAG)
  );
  public static final Field SCHEDULE_ID = text("scheduleId", "", 128);

  public static Model model(String collection) {
    return MODELS.stream()
      .filter(m -> m.collection.equals(collection))
      .findFirst()
      .orElseThrow(() -> new IllegalArgumentException("없는 기록 종류입니다."));
  }

  public static Set<String> children(String collection, String id) {
    return switch (collection) {
      case "estimates" -> Set.of("items");
      case "worklogs" -> Set.of("items", "photos");
      case "defects" -> Set.of("photos", "scheduleId");
      case "schedules", "payments" -> Set.of("gcal");
      case "settings" -> switch (id) {
        case "trades" -> Set.of("list");
        case "holidays" -> Set.of("days");
        case "roles" -> Set.of("map");
        default -> Set.of();
      };
      default -> Set.of();
    };
  }

  public static List<Field> fields(Model model, String id) {
    if (!model.collection.equals("settings")) return model.fields;
    Set<String> allowed = switch (id) {
      case "calendar" -> Set.of(
        "calendarId",
        "calendarName",
        "auto",
        "schedules",
        "payments",
        "lastSync"
      );
      case "features" -> Set.of("useLabor");
      case "holidays" -> Set.of("source", "fetchedAt");
      case "roles", "trades" -> Set.of();
      default -> throw new IllegalArgumentException(
        "지원하지 않는 설정 종류입니다."
      );
    };
    return model.fields
      .stream()
      .filter(f -> allowed.contains(f.json))
      .toList();
  }

  private RelationalSchema() {}
}
