package com.gozip.backend.store;

import com.gozip.backend.auth.CurrentAccount;
import com.gozip.backend.common.ApiException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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

  public DocumentService(DocumentRepository documents, JsonMapper json) {
    this.documents = documents;
    this.json = json;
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
    ) {
      bad("주소와 기록의 번호가 다릅니다.");
    }
    String projectId = null;
    if (PROJECT_COLLECTIONS.contains(collection)) {
      projectId = row.path("projectId").asString("");
      checkId(projectId);
      // 현장 이동도 가능하게 양쪽 현장을 정렬된 순서로 잠급니다.
      var previous = documents.findById(StoredDocument.key(collection, id));
      var parents = new java.util.TreeSet<String>();
      parents.add(projectId);
      previous.ifPresent(d -> parents.add(d.projectId));
      for (String parent : parents) {
        documents
          .lockByKey(StoredDocument.key("projects", parent))
          .orElseThrow(this::missing);
      }
    }
    StoredDocument doc = documents
      .lockByKey(StoredDocument.key(collection, id))
      .orElse(null);
    String expected = row.path("updatedAt").asString("");
    if (doc == null) {
      if (!expected.isEmpty()) conflict();
      doc = new StoredDocument(collection, id);
    } else {
      checkVersion(doc, expected);
    }
    Access.keepHidden(
      me,
      collection,
      row,
      doc.payload == null ? null : read(doc)
    );
    if (collection.equals("projects")) validateProject(row);
    Instant now = Instant.now();
    if (doc.updatedAt != null && !now.isAfter(Instant.parse(doc.updatedAt))) {
      now = Instant.parse(doc.updatedAt).plusNanos(1);
    }
    doc.updatedAt = now.toString();
    row.put("id", id);
    row.put("updatedAt", doc.updatedAt);
    doc.projectId = projectId;
    doc.payload = json.writeValueAsString(row);
    if (doc.payload.getBytes(StandardCharsets.UTF_8).length > 1024 * 1024) {
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        "기록 하나는 1MB 이하로 저장해 주세요."
      );
    }
    documents.saveAndFlush(doc);
    return Access.hide(me, collection, row);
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
    // 모든 작업의 잠금 순서: 현장 → 하위 기록.
    if (PROJECT_COLLECTIONS.contains(collection)) {
      var child = documents.findById(StoredDocument.key(collection, id));
      if (child.isEmpty()) return;
      documents.lockByKey(
        StoredDocument.key("projects", child.get().projectId)
      );
    }
    var found = documents.lockByKey(StoredDocument.key(collection, id));
    if (found.isEmpty()) return;
    var doc = found.get();
    checkVersion(doc, expected);
    if (collection.equals("projects")) {
      documents.deleteAll(
        documents.findByProjectIdAndCollectionIn(id, PROJECT_COLLECTIONS)
      );
    }
    documents.delete(doc);
    documents.flush();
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
