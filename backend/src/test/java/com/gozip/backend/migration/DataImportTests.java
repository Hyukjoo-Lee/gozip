package com.gozip.backend.migration;

import static org.junit.jupiter.api.Assertions.*;

import com.gozip.backend.store.DocumentService;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.node.ObjectNode;

class DataImportTests {

  @TempDir
  Path temporary;

  Connection db;

  @BeforeEach
  void connect() throws Exception {
    String url = System.getenv("GOZIP_TEST_DB_URL");
    assertNotNull(url);
    assertTrue(
      url.matches("jdbc:oracle:thin:@//127\\.0\\.0\\.1:[0-9]+/FREEPDB1")
    );
    String password = System.getenv("GOZIP_TEST_DB_PASSWORD");
    db = DriverManager.getConnection(url, "GOZIP_TEST", password);
    try (
      var s = db.createStatement();
      var rs = s.executeQuery("SELECT USER FROM dual")
    ) {
      rs.next();
      assertEquals("GOZIP_TEST", rs.getString(1));
    }
    Flyway.configure()
      .dataSource(url, "GOZIP_TEST", password)
      .locations("classpath:db/migration/oracle")
      .cleanDisabled(true)
      .load()
      .migrate();
    try (var s = db.createStatement()) {
      s.executeUpdate(
        "UPDATE erp_storage_state SET storage_state='PENDING' WHERE id=1"
      );
      s.executeUpdate("DELETE FROM erp_documents");
    }
  }

  @AfterEach
  void close() throws Exception {
    if (db != null) {
      try (var s = db.createStatement()) {
        s.executeUpdate("DELETE FROM erp_documents");
        s.executeUpdate(
          "UPDATE erp_storage_state SET storage_state='ACTIVE' WHERE id=1"
        );
      }
      db.close();
    }
  }

  ObjectNode source() {
    var root = DataImport.JSON.createObjectNode();
    root.put("exportedAt", "2026-12-04T00:00:00Z");
    var cols = root.putObject("collections");
    DocumentService.COLLECTIONS.forEach(cols::putArray);
    cols
      .withArray("projects")
      .addObject()
      .put("id", "p1")
      .put("name", "가짜 현장")
      .put("status", "상담")
      .put("contract", 12345678);
    cols
      .withArray("quotes")
      .addObject()
      .put("id", "q1")
      .put("draft", "가".repeat(32000));
    cols
      .withArray("schedules")
      .addObject()
      .put("id", "s1")
      .put("projectId", "p1")
      .put("trashed", true)
      .put("updatedAt", "2026-12-03T10:00:00Z");
    cols
      .withArray("worklogs")
      .addObject()
      .put("id", "w1")
      .put("projectId", "p1")
      .putArray("photos")
      .addObject()
      .put("id", "legacy-photo");
    return recount(root);
  }

  ObjectNode recount(ObjectNode root) {
    var counts = root.putObject("counts");
    int total = 0;
    for (String c : DocumentService.COLLECTIONS) {
      int n = root.path("collections").path(c).size();
      counts.put(c, n);
      total += n;
    }
    root.put("total", total);
    return root;
  }

  DataImport.Prepared prepare(ObjectNode value) throws Exception {
    return DataImport.prepare(DataImport.JSON.writeValueAsBytes(value));
  }

  int count() throws Exception {
    try (
      var s = db.createStatement();
      var rs = s.executeQuery("SELECT COUNT(*) FROM erp_documents")
    ) {
      rs.next();
      return rs.getInt(1);
    }
  }

  @Test
  void importsLargeClobPreservesFieldsAndLegacyLinks() throws Exception {
    var data = prepare(source());
    assertEquals(3, data.filledTimestamps());
    assertEquals(1, data.unassignedQuotes());
    assertEquals(1, data.photoRefs());
    assertEquals(0, DataImport.collisions(db, data));
    assertEquals(0, count());
    DataImport.apply(db, data, temporary.resolve("backup.json"));
    assertEquals(4, count());
    DataImport.verify(db, data);
    var backup = DataImport.JSON.readTree(
      java.nio.file.Files.readAllBytes(temporary.resolve("backup.json"))
    );
    assertEquals(0, backup.path("snapshot").path("records").size());
  }

  @Test
  void rerunStopsWithoutChangingExistingRows() throws Exception {
    var data = prepare(source());
    DataImport.apply(db, data, temporary.resolve("first.json"));
    assertThrows(IllegalArgumentException.class, () ->
      DataImport.apply(db, data, temporary.resolve("second.json"))
    );
    assertEquals(4, count());
    DataImport.verify(db, data);
  }

  @Test
  void lateDatabaseFailureRollsBackEarlierInsert() throws Exception {
    var data = prepare(source());
    var rows = new ArrayList<>(data.rows());
    rows.add(
      new DataImport.Row(
        "projects",
        "x".repeat(200),
        null,
        DataImport.JSON.createObjectNode()
          .put("id", "bad")
          .put("updatedAt", "2026-12-04T00:00:00Z")
      )
    );
    var invalid = new DataImport.Prepared(
      rows,
      data.counts(),
      data.sha256(),
      data.filledTimestamps(),
      data.unassignedQuotes(),
      data.photoRefs()
    );
    assertThrows(SQLException.class, () ->
      DataImport.apply(db, invalid, temporary.resolve("rollback.json"))
    );
    assertEquals(0, count());
  }

  @Test
  void rejectsDuplicateIdsCountsUnknownCollectionsAndBrokenParents() throws Exception {
    var duplicate = source();
    duplicate
      .withObject("collections")
      .withArray("projects")
      .add(duplicate.path("collections").path("projects").get(0).deepCopy());
    recount(duplicate);
    assertThrows(IllegalArgumentException.class, () -> prepare(duplicate));
    var counts = source();
    counts.put("total", 999);
    assertThrows(IllegalArgumentException.class, () -> prepare(counts));
    var unknown = source();
    unknown.withObject("collections").putArray("unknown");
    assertThrows(IllegalArgumentException.class, () -> prepare(unknown));
    var broken = source();
    ((ObjectNode) broken.path("collections").path("schedules").get(0)).put(
      "projectId",
      "missing"
    );
    assertThrows(IllegalArgumentException.class, () -> prepare(broken));
    assertEquals(0, count());
  }
}
