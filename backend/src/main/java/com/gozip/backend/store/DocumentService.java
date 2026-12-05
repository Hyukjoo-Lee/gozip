package com.gozip.backend.store;

import com.gozip.backend.auth.CurrentAccount;
import com.gozip.backend.common.ApiException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
public class DocumentService {

  public static final List<String> COLLECTIONS = List.of(
    "projects",
    "estimates",
    "costs",
    "schedules",
    "payments",
    "settings",
    "vendors",
    "defects",
    "worklogs",
    "members",
    "syncstate",
    "quotes"
  );
  private static final Set<String> PROJECT_COLLECTIONS = Set.of(
    "estimates",
    "costs",
    "schedules",
    "payments",
    "defects",
    "worklogs",
    "quotes"
  );
  private final DocumentRepository documents;
  private final JsonMapper json;
  private final ApplicationEventPublisher events;

  public DocumentService(
    DocumentRepository documents,
    JsonMapper json,
    ApplicationEventPublisher events
  ) {
    this.documents = documents;
    this.json = json;
    this.events = events;
  }

  @Transactional(readOnly = true)
  public Map<String, List<ObjectNode>> snapshot(CurrentAccount me) {
    Map<String, List<ObjectNode>> result = new LinkedHashMap<>();
    var all = documents.findAll();
    for (String collection : COLLECTIONS) {
      result.put(
        collection,
        !Access.canRead(me, collection)
          ? List.of()
          : all
              .stream()
              .filter(d -> d.collection.equals(collection))
              .map(d -> Access.hide(me, collection, read(d)))
              .toList()
      );
    }
    return result;
  }

  @Transactional(readOnly = true)
  public List<ObjectNode> list(CurrentAccount me, String collection) {
    checkCollection(collection);
    if (!Access.canRead(me, collection)) return List.of();
    return documents
      .findByCollectionOrderByDocumentId(collection)
      .stream()
      .map(d -> Access.hide(me, collection, read(d)))
      .toList();
  }

  @Transactional(readOnly = true)
  public ObjectNode get(CurrentAccount me, String collection, String id) {
    checkAddress(collection, id);
    if (!Access.canRead(me, collection)) me.require("money");
    return Access.hide(
      me,
      collection,
      read(
        documents
          .findById(StoredDocument.key(collection, id))
          .orElseThrow(this::missing)
      )
    );
  }

  @Transactional
  public ObjectNode save(
    CurrentAccount me,
    String collection,
    String id,
    JsonNode input
  ) {
    checkAddress(collection, id);
    me.require(Access.writeNeed(collection, id, false));
    if (input == null || !input.isObject()) bad(
      "저장할 내용은 JSON 객체여야 합니다."
    );
    ObjectNode row = (ObjectNode) input.deepCopy();
    if (
      row.has("id") &&
      (!row.get("id").isString() || !id.equals(row.get("id").asString()))
    ) bad("주소와 기록의 번호가 다릅니다.");
    // 소규모 팀의 연결/삭제를 직렬화합니다. 모든 잠금은 한 트랜잭션에서 해제됩니다.
    documents.lockWrites();
    StoredDocument doc = documents
      .lockByKey(StoredDocument.key(collection, id))
      .orElse(null);
    String expected = row.path("updatedAt").asString("");
    if (doc == null) {
      if (!expected.isEmpty()) conflict();
      doc = new StoredDocument(collection, id);
    } else checkVersion(doc, expected);
    Access.keepHidden(
      me,
      collection,
      row,
      doc.payload == null ? null : read(doc)
    );
    row.put("id", id);
    lockParents(collection, row, doc);
    if (collection.equals("projects")) validateProject(row);
    if (collection.equals("defects")) saveDefect(me, row, doc);
    else if (collection.equals("schedules")) saveSchedule(me, row, doc);
    else persist(me, doc, row);
    return Access.hide(me, collection, read(doc));
  }

  private void lockParents(
    String collection,
    ObjectNode row,
    StoredDocument previous
  ) {
    if (!PROJECT_COLLECTIONS.contains(collection)) return;
    String project = row.path("projectId").asString("");
    boolean unassigned = collection.equals("quotes") && project.isEmpty();
    if (!unassigned) checkId(project);
    var parents = new java.util.TreeSet<String>();
    if (!unassigned) parents.add(project);
    if (
      previous.projectId != null && !previous.projectId.isEmpty()
    ) parents.add(previous.projectId);
    for (String id : parents)
      documents
        .lockByKey(StoredDocument.key("projects", id))
        .orElseThrow(this::missing);
  }

  private void saveDefect(
    CurrentAccount me,
    ObjectNode row,
    StoredDocument doc
  ) {
    String previous =
      doc.payload == null ? "" : read(doc).path("scheduleId").asString("");
    String requested = row.path("scheduleId").asString("");
    if (
      !previous.isEmpty() && !requested.isEmpty() && !previous.equals(requested)
    ) bad("이미 연결된 방문 공정을 먼저 확인해 주세요.");
    String linked = previous.isEmpty() ? requested : previous;
    StoredDocument schedule = linked.isEmpty()
      ? null
      : documents
          .lockByKey(StoredDocument.key("schedules", linked))
          .orElseThrow(this::missing);
    ObjectNode scheduleRow =
      schedule == null ? json.createObjectNode() : read(schedule);
    if (schedule != null) {
      String owner = scheduleRow.path("defectId").asString("");
      if (!owner.isEmpty() && !owner.equals(doc.documentId)) bad(
        "다른 하자에 연결된 공정입니다."
      );
      if (
        !java.util.Objects.equals(
          schedule.projectId,
          row.path("projectId").asString()
        ) &&
        !java.util.Objects.equals(schedule.projectId, doc.projectId)
      ) bad("같은 현장의 방문 공정만 연결할 수 있습니다.");
    }
    boolean automatic =
      row.path("addSchedule").asBoolean(false) &&
      !row.path("visitDate").asString("").isEmpty();
    boolean move =
      schedule != null &&
      !java.util.Objects.equals(
        schedule.projectId,
        row.path("projectId").asString()
      );
    if (automatic && schedule == null) {
      schedule = new StoredDocument(
        "schedules",
        java.util.UUID.randomUUID().toString()
      );
      linked = schedule.documentId;
    }
    if (schedule != null) row.put("scheduleId", linked);
    persist(me, doc, row);
    if (schedule != null && (automatic || move || previous.isEmpty())) {
      me.require("sched");
      scheduleRow
        .put("id", linked)
        .put("projectId", row.path("projectId").asString())
        .put("defectId", doc.documentId);
      if (automatic) {
        scheduleRow
          .put("trade", row.path("trade").asString(""))
          .put("team", row.path("team").asString(""))
          .put("start", row.path("visitDate").asString())
          .put("end", row.path("visitDate").asString());
        String content = row
          .path("content")
          .asString("")
          .replaceAll("\\s+", " ");
        scheduleRow
          .put(
            "memo",
            "(하자) " +
              (row.path("location").asString("").isEmpty()
                ? ""
                : row.path("location").asString() + " ") +
              content.substring(0, Math.min(content.length(), 40))
          )
          .put("trashed", false)
          .put("days", "");
        if (!scheduleRow.has("workers")) scheduleRow.put("workers", "");
        if (!scheduleRow.has("wage")) scheduleRow.put("wage", "");
      }
      persist(me, schedule, scheduleRow);
    }
  }

  private void saveSchedule(
    CurrentAccount me,
    ObjectNode row,
    StoredDocument doc
  ) {
    String old =
      doc.payload == null ? "" : read(doc).path("defectId").asString("");
    String next = row.path("defectId").asString("");
    StoredDocument defect = null;
    ObjectNode defectRow = null;
    if (!next.isEmpty()) {
      checkId(next);
      defect = documents
        .lockByKey(StoredDocument.key("defects", next))
        .orElseThrow(this::missing);
      defectRow = read(defect);
      String linked = defectRow.path("scheduleId").asString("");
      if (
        !linked.isEmpty() && !linked.equals(doc.documentId)
      ) throw new ApiException(
        HttpStatus.CONFLICT,
        "이미 방문 공정이 연결된 하자입니다."
      );
      if (
        !java.util.Objects.equals(
          defect.projectId,
          row.path("projectId").asString()
        )
      ) {
        if (!old.equals(next)) bad("같은 현장의 하자만 연결할 수 있습니다.");
        defectRow.put("projectId", row.path("projectId").asString());
      }
    }
    persist(me, doc, row);
    if (!old.isEmpty() && !old.equals(next)) {
      StoredDocument previous = documents
        .lockByKey(StoredDocument.key("defects", old))
        .orElseThrow(this::missing);
      ObjectNode original = read(previous);
      original.remove("scheduleId");
      persist(me, previous, original);
    }
    if (defect != null) {
      defectRow.put("scheduleId", doc.documentId);
      persist(me, defect, defectRow);
    }
  }

  private void persist(CurrentAccount me, StoredDocument doc, ObjectNode row) {
    Instant now = Instant.now();
    if (
      doc.updatedAt != null && !now.isAfter(Instant.parse(doc.updatedAt))
    ) now = Instant.parse(doc.updatedAt).plusNanos(1);
    doc.updatedAt = now.toString();
    row.put("id", doc.documentId).put("updatedAt", doc.updatedAt);
    doc.projectId = row.path("projectId").asString(null);
    if ("".equals(doc.projectId)) doc.projectId = null;
    doc.payload = json.writeValueAsString(row);
    if (
      doc.payload.getBytes(StandardCharsets.UTF_8).length > 1024 * 1024
    ) throw new ApiException(
      HttpStatus.PAYLOAD_TOO_LARGE,
      "기록 하나는 1MB 이하로 저장해 주세요."
    );
    documents.saveAndFlush(doc);
    events.publishEvent(
      new ChangeEvent(
        doc.collection,
        doc.documentId,
        "save",
        doc.updatedAt,
        doc.projectId,
        me.id()
      )
    );
  }

  @Transactional
  public void delete(
    CurrentAccount me,
    String collection,
    String id,
    String expected
  ) {
    checkAddress(collection, id);
    me.require(Access.writeNeed(collection, id, true));
    documents.lockWrites();
    var found = documents.lockByKey(StoredDocument.key(collection, id));
    if (found.isEmpty()) return;
    StoredDocument doc = found.get();
    checkVersion(doc, expected);
    var all = documents.findAll();
    var plan = new java.util.LinkedHashMap<String, StoredDocument>();
    plan.put(doc.documentKey, doc);
    if (collection.equals("projects")) for (var child : all)
      if (
        id.equals(child.projectId) &&
        PROJECT_COLLECTIONS.contains(child.collection)
      ) plan.put(child.documentKey, child);
    for (var deleting : java.util.List.copyOf(plan.values()))
      if (deleting.collection.equals("defects")) {
        String schedule = read(deleting).path("scheduleId").asString("");
        if (!schedule.isEmpty()) for (var child : all)
          if (
            child.documentKey.equals(StoredDocument.key("schedules", schedule))
          ) plan.put(child.documentKey, child);
      }
    for (var other : all)
      if (
        other.collection.equals("estimates") &&
        !plan.containsKey(other.documentKey)
      ) {
        String quote = read(other).path("quoteId").asString("");
        if (
          !quote.isEmpty() &&
          plan.containsKey(StoredDocument.key("quotes", quote))
        ) throw new ApiException(
          HttpStatus.CONFLICT,
          "다른 견적서가 사용하는 자동 견적입니다. 연결을 먼저 해제해 주세요."
        );
      }
    for (var deleting : plan.values())
      if (deleting.collection.equals("schedules")) {
        String defectId = read(deleting).path("defectId").asString("");
        if (
          !defectId.isEmpty() &&
          !plan.containsKey(StoredDocument.key("defects", defectId))
        ) {
          var defect = documents
            .lockByKey(StoredDocument.key("defects", defectId))
            .orElseThrow(this::missing);
          ObjectNode value = read(defect);
          value.remove("scheduleId");
          // 공정을 먼저 삭제해야 역조회로 지운 연결이 다시 나타나지 않습니다.
          documents.delete(deleting);
          persist(me, defect, value);
        }
      }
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
    for (String kind : order)
      for (var deleting : plan.values())
        if (deleting.collection.equals(kind)) {
          documents.delete(deleting);
          events.publishEvent(
            new ChangeEvent(
              kind,
              deleting.documentId,
              "delete",
              "",
              deleting.projectId,
              me.id()
            )
          );
        }
  }

  private ObjectNode read(StoredDocument doc) {
    return (ObjectNode) json.readTree(doc.payload);
  }

  private void validateProject(ObjectNode row) {
    if (
      !row.path("name").isString() || row.path("name").asString("").isBlank()
    ) {
      bad("현장명을 입력해 주세요.");
    }
    if (
      !Set.of(
        "상담",
        "견적",
        "미계약",
        "계약",
        "시공중",
        "완료",
        "보류"
      ).contains(row.path("status").asString(""))
    ) bad("현장 단계를 확인해 주세요.");
    if (row.path("startTbd").asBoolean(false)) row.put("start", "");
    String start = row.path("start").asString("");
    String end = row.path("end").asString("");
    try {
      if (!start.isEmpty()) java.time.LocalDate.parse(start);
      if (!end.isEmpty()) java.time.LocalDate.parse(end);
    } catch (java.time.format.DateTimeParseException e) {
      bad("날짜는 YYYY-MM-DD 형식으로 입력해 주세요.");
    }
    if (!start.isEmpty() && !end.isEmpty() && end.compareTo(start) < 0) {
      bad("준공일이 착공일보다 빠릅니다.");
    }
  }

  private void checkAddress(String collection, String id) {
    checkCollection(collection);
    checkId(id);
  }

  private void checkCollection(String collection) {
    if (!COLLECTIONS.contains(collection)) throw new ApiException(
      HttpStatus.NOT_FOUND,
      "없는 기록 종류입니다."
    );
  }

  private void checkId(String id) {
    if (id == null || !id.matches("[A-Za-z0-9_-]{1,128}")) bad(
      "기록 번호를 확인해 주세요."
    );
  }

  private void checkVersion(StoredDocument doc, String expected) {
    if (!doc.updatedAt.equals(expected)) conflict();
  }

  private void conflict() {
    throw new ApiException(
      HttpStatus.CONFLICT,
      "다른 사람이 먼저 고쳤습니다. 새로고침 후 다시 확인해 주세요."
    );
  }

  private ApiException missing() {
    return new ApiException(
      HttpStatus.NOT_FOUND,
      "현장 또는 기록을 찾을 수 없습니다."
    );
  }

  private void bad(String message) {
    throw new ApiException(HttpStatus.BAD_REQUEST, message);
  }
}
