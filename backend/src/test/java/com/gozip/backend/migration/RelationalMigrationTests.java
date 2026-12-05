package com.gozip.backend.migration;

import static org.junit.jupiter.api.Assertions.*;

import com.gozip.backend.store.*;
import java.nio.file.Path;
import java.sql.*;
import java.util.*;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.node.ObjectNode;

class RelationalMigrationTests {

  Connection db;

  @TempDir
  Path temporary;

  @BeforeEach
  void connect() throws Exception {
    String url = System.getenv("GOZIP_TEST_DB_URL");
    assertNotNull(url);
    assertTrue(
      url.matches("jdbc:oracle:thin:@//127\\.0\\.0\\.1:[0-9]+/FREEPDB1")
    );
    String password = System.getenv("GOZIP_TEST_DB_PASSWORD");
    Flyway.configure()
      .dataSource(url, "GOZIP_TEST", password)
      .locations("classpath:db/migration/oracle")
      .cleanDisabled(true)
      .load()
      .migrate();
    db = DriverManager.getConnection(url, "GOZIP_TEST", password);
    var store = new RelationalStore(db, DataImport.JSON);
    assertEquals(
      "GOZIP_TEST",
      store.query("SELECT USER u FROM dual").getFirst().get("u")
    );
    store.execute(
      "UPDATE ERP_STORAGE_STATE SET storage_state='PENDING' WHERE id=1"
    );
    store.execute("UPDATE ERP_SCHEDULES SET defect_id=NULL");
    var all = store.readAll();
    for (String c : List.of(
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
    ))
      for (var row : all)
        if (row.collection().equals(c)) store.delete(c, row.id());
    store.execute("DELETE FROM ERP_PHOTOS");
    store.execute("DELETE FROM ERP_DOCUMENTS");
  }

  @AfterEach
  void close() throws Exception {
    if (db != null) {
      var store = new RelationalStore(db, DataImport.JSON);
      store.execute(
        "UPDATE ERP_STORAGE_STATE SET storage_state='PENDING' WHERE id=1"
      );
      store.execute("DELETE FROM ERP_DOCUMENTS");
      store.execute(
        "UPDATE ERP_STORAGE_STATE SET storage_state='ACTIVE' WHERE id=1"
      );
      db.close();
    }
  }

  DataImport.Prepared fakeData() throws Exception {
    ObjectNode root = DataImport.JSON.createObjectNode().put(
      "exportedAt",
      "2026-12-04T00:00:00Z"
    );
    var columns = root.putObject("collections");
    DocumentService.COLLECTIONS.forEach(columns::putArray);
    columns
      .withArray("projects")
      .addObject()
      .put("id", "p1")
      .put("name", "가짜 현장")
      .put("status", "상담")
      .put("contract", "001234.50")
      .put("area", "")
      .putNull("phone");
    columns
      .withArray("quotes")
      .addObject()
      .put("id", "q1")
      .put("state", "가".repeat(40000))
      .put("grand", 1234.5);
    var estimate = columns
      .withArray("estimates")
      .addObject()
      .put("id", "e1")
      .put("projectId", "p1")
      .put("quoteId", "q1");
    var items = estimate.putArray("items");
    items
      .addObject()
      .put("name", "가짜 자재")
      .put("qty", 2.5)
      .put("price", 123.456);
    items.addObject().put("name", "가짜 할인").put("qty", 1).put("price", -50);
    columns
      .withArray("defects")
      .addObject()
      .put("id", "d1")
      .put("projectId", "p1")
      .put("scheduleId", "s1")
      .put("visitDate", "");
    var schedule = columns
      .withArray("schedules")
      .addObject()
      .put("id", "s1")
      .put("projectId", "p1")
      .put("defectId", "d1")
      .put("trashed", true)
      .put("trashedAt", "2026-12-04T09:00:00+09:00");
    schedule
      .putObject("gcal")
      .put("hash", "sync:" + "가".repeat(400))
      .put("gUpdated", "2026-12-04T00:00:00.000Z");
    var log = columns
      .withArray("worklogs")
      .addObject()
      .put("id", "w1")
      .put("projectId", "p1")
      .put("author", "legacy");
    log.putArray("items");
    log.putArray("photos").addObject().put("id", "legacy-photo");
    columns
      .withArray("settings")
      .addObject()
      .put("id", "trades")
      .putArray("list")
      .add("목공")
      .add("도장");
    columns
      .withArray("settings")
      .addObject()
      .put("id", "holidays")
      .putObject("days")
      .put("2026-12-25", "가짜 휴일");
    columns
      .withArray("settings")
      .addObject()
      .put("id", "roles")
      .putObject("map")
      .put("legacy", "보기");
    var counts = root.putObject("counts");
    int total = 0;
    for (String c : DocumentService.COLLECTIONS) {
      counts.put(c, columns.path(c).size());
      total += columns.path(c).size();
    }
    root.put("total", total);
    return DataImport.prepare(DataImport.JSON.writeValueAsBytes(root));
  }

  void seed() throws Exception {
    DataImport.apply(db, fakeData(), temporary.resolve("legacy-backup.json"));
    new RelationalStore(db, DataImport.JSON).execute(
      "UPDATE ERP_DOCUMENTS SET revision=7 WHERE document_key='projects:p1'"
    );
  }

  @Test
  void convertsExactShapeDecimalsLinksAndArchiveWithoutChangingAccounts() throws Exception {
    seed();
    var source = RelationalMigration.source(db);
    String hash = RelationalMigration.hash(source);
    RelationalMigration.validate(source);
    var counts = RelationalMigration.apply(db, hash, () -> {});
    assertEquals(9, counts.get("ERP_RECORDS"));
    assertEquals(2, counts.get("ERP_ESTIMATE_ITEMS"));
    var store = new RelationalStore(db, DataImport.JSON);
    RelationalMigration.verify(source, store.readAll());
    assertEquals(
      "MISSING",
      store
        .query("SELECT storage_state FROM ERP_PHOTOS WHERE id='legacy-photo'")
        .getFirst()
        .get("storage_state")
    );
    assertEquals(
      "ACTIVE",
      store
        .query("SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1")
        .getFirst()
        .get("storage_state")
    );
    assertEquals(
      new java.math.BigDecimal("123.456"),
      store
        .query("SELECT unit_price FROM ERP_ESTIMATE_ITEMS WHERE position=1")
        .getFirst()
        .get("unit_price")
    );
    assertEquals(7, store.find("projects:p1").orElseThrow().revision());
    assertThrows(SQLException.class, () ->
      store.execute("DELETE FROM ERP_DOCUMENTS")
    );
    assertThrows(IllegalArgumentException.class, () ->
      RelationalMigration.apply(db, hash, () -> {})
    );
  }

  @Test
  void midConversionFailureRollsBackEveryBusinessRowAndState() throws Exception {
    seed();
    String hash = RelationalMigration.hash(RelationalMigration.source(db));
    assertThrows(IllegalStateException.class, () ->
      RelationalMigration.apply(db, hash, () -> {
        throw new IllegalStateException("가짜 실패");
      })
    );
    var store = new RelationalStore(db, DataImport.JSON);
    assertTrue(store.readAll().isEmpty());
    assertEquals(
      "PENDING",
      store
        .query("SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1")
        .getFirst()
        .get("storage_state")
    );
    assertEquals(
      hash,
      RelationalMigration.hash(RelationalMigration.source(db))
    );
    RelationalMigration.apply(db, hash, () -> {});
  }

  @Test
  void preflightRejectsUnknownFieldsAndBackupChangesWithoutInserting() throws Exception {
    seed();
    var source = RelationalMigration.source(db);
    var malformed = new ArrayList<>(source);
    var first = source.getFirst();
    malformed.set(
      0,
      new RelationalStore.RecordData(
        first.collection(),
        first.id(),
        first.data().deepCopy().put("unknown", "가짜 값"),
        first.revision()
      )
    );
    assertThrows(IllegalArgumentException.class, () ->
      RelationalMigration.validate(malformed)
    );
    assertThrows(IllegalArgumentException.class, () ->
      RelationalMigration.apply(db, "changed-backup", () -> {})
    );
    assertTrue(new RelationalStore(db, DataImport.JSON).readAll().isEmpty());
  }
}
