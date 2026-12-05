package com.gozip.backend.store;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
abstract class StoreApiTests {

  @TempDir
  static Path photoDirectory;

  @DynamicPropertySource
  static void photoDirectory(DynamicPropertyRegistry properties) {
    properties.add("gozip.photos-directory", () -> photoDirectory.toString());
  }

  @Value("${local.server.port}")
  int port;

  @Autowired
  DocumentRepository documents;

  @Autowired
  JsonMapper json;

  @Autowired
  com.gozip.backend.auth.AccountService accountService;

  @Autowired
  JdbcTemplate jdbcTemplate;

  private CookieManager cookies;
  private HttpClient http;

  @BeforeEach
  void clearFakeRecords() throws Exception {
    documents.deleteAll();
    jdbcTemplate.update("DELETE FROM erp_accounts");
    accountService.create("test-admin", "가짜 관리자", "관리자", PASSWORD);
    loginAs("test-admin");
  }

  static final String PASSWORD = "fake-password-1";

  // 새 쿠키 저장소로 다시 로그인합니다(역할별 확인용).
  void loginAs(String loginId) throws Exception {
    cookies = new CookieManager();
    http = HttpClient.newBuilder().cookieHandler(cookies).build();
    assertThat(request("GET", "/auth/me", null).statusCode()).isEqualTo(401);
    var body = json
      .createObjectNode()
      .put("loginId", loginId)
      .put("password", PASSWORD);
    assertThat(request("POST", "/auth/login", body).statusCode()).isEqualTo(
      200
    );
  }

  private HttpRequest.Builder builder(URI u) {
    var token = cookies
      .getCookieStore()
      .getCookies()
      .stream()
      .filter(c -> c.getName().equals("XSRF-TOKEN"))
      .map(HttpCookie::getValue)
      .findFirst()
      .orElse("");
    return HttpRequest.newBuilder(u).header("X-XSRF-TOKEN", token);
  }

  @Test
  void healthAndEmptySnapshot() throws Exception {
    assertThat(request("GET", "/health", null).statusCode()).isEqualTo(200);
    JsonNode data = body(request("GET", "/store", null));
    for (String collection : DocumentService.COLLECTIONS)
      assertThat(data.get(collection).isArray()).isTrue();
  }

  @Test
  void projectCrudKeepsOriginalShapeAndUsesServerTimestamp() throws Exception {
    var created = createProject("p1");
    assertThat(created.get("updatedAt").asString()).isNotBlank();
    assertThat(body(request("GET", "/projects/p1", null))).isEqualTo(created);
    assertThat(body(request("GET", "/projects", null)).size()).isEqualTo(1);
    var edited = created.deepCopy().put("name", "수정한 가짜 현장");
    var response = request("PUT", "/projects/p1", edited);
    assertThat(response.statusCode()).isEqualTo(200);
    var saved = body(response);
    assertThat(saved.get("updatedAt").asString()).isNotEqualTo(
      created.get("updatedAt").asString()
    );
    assertThat(
      request("DELETE", versioned("/projects/p1", saved), null).statusCode()
    ).isEqualTo(204);
    assertThat(request("GET", "/projects/p1", null).statusCode()).isEqualTo(
      404
    );
  }

  @Test
  void staleWritesAndDeletesCannotOverwriteOrResurrectRecords() throws Exception {
    var original = createProject("p1");
    var latest = body(
      request(
        "PUT",
        "/projects/p1",
        original.deepCopy().put("memo", "먼저 저장")
      )
    );
    assertThat(request("PUT", "/projects/p1", original).statusCode()).isEqualTo(
      409
    );
    assertThat(
      request("DELETE", versioned("/projects/p1", original), null).statusCode()
    ).isEqualTo(409);
    assertThat(request("DELETE", "/projects/p1", null).statusCode()).isEqualTo(
      409
    );
    assertThat(
      request("PUT", "/projects/p1", project()).statusCode()
    ).isEqualTo(409);
    assertThat(body(request("GET", "/projects/p1", null))).isEqualTo(latest);
    request("DELETE", versioned("/projects/p1", latest), null);
    assertThat(request("PUT", "/projects/p1", latest).statusCode()).isEqualTo(
      409
    );
  }

  @Test
  void simultaneousChangesHaveExactlyOneWinner() throws Exception {
    var original = createProject("p1");
    var a = CompletableFuture.supplyAsync(() ->
      putUnchecked("/projects/p1", original.deepCopy().put("memo", "A"))
    );
    var b = CompletableFuture.supplyAsync(() ->
      putUnchecked("/projects/p1", original.deepCopy().put("memo", "B"))
    );
    assertThat(List.of(a.get(), b.get())).containsExactlyInAnyOrder(200, 409);
  }

  @Test
  void deletingProjectAlsoDeletesAllRelatedRecordsAndTrashOnlyForThatProject() throws Exception {
    var p1 = createProject("p1");
    createProject("p2");
    for (String collection : List.of(
      "estimates",
      "costs",
      "schedules",
      "payments",
      "defects",
      "worklogs",
      "quotes"
    )) {
      assertThat(
        request(
          "PUT",
          "/" + collection + "/related",
          collection.equals("schedules")
            ? json
                .createObjectNode()
                .put("projectId", "p1")
                .put("trashed", true)
            : json.createObjectNode().put("projectId", "p1")
        ).statusCode()
      ).isEqualTo(200);
      assertThat(
        request(
          "PUT",
          "/" + collection + "/other",
          json.createObjectNode().put("projectId", "p2")
        ).statusCode()
      ).isEqualTo(200);
    }
    request(
      "PUT",
      "/vendors/vendor",
      json.createObjectNode().put("name", "가짜 업체")
    );
    var trades = json.createObjectNode();
    trades.putArray("list").add("목공");
    request("PUT", "/settings/trades", trades);
    assertThat(
      request("DELETE", versioned("/projects/p1", p1), null).statusCode()
    ).isEqualTo(204);
    var snapshot = body(request("GET", "/store", null));
    assertThat(snapshot.get("projects").size()).isEqualTo(1);
    for (String collection : List.of(
      "estimates",
      "costs",
      "schedules",
      "payments",
      "defects",
      "worklogs",
      "quotes"
    )) {
      assertThat(snapshot.get(collection).size()).isEqualTo(1);
      assertThat(
        snapshot.get(collection).get(0).get("projectId").asString()
      ).isEqualTo("p2");
    }
    assertThat(snapshot.get("vendors").size()).isEqualTo(1);
    assertThat(snapshot.get("settings").size()).isEqualTo(1);
  }

  @Test
  void largeQuotesNestedItemsAndTrashedSchedulesRoundTrip() throws Exception {
    createProject("p1");
    var quote = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("state", "가".repeat(32000));
    var response = request("PUT", "/quotes/q1", quote);
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(
      body(request("GET", "/quotes/q1", null))
        .get("state")
        .asString()
    ).hasSize(32000);
    var schedule = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("trashed", true);
    request("PUT", "/schedules/s1", schedule);
    assertThat(
      body(request("GET", "/store", null))
        .get("schedules")
        .get(0)
        .get("trashed")
        .asBoolean()
    ).isTrue();
  }

  @Test
  void childRecordsRequireExistingProjectAndCanMoveBetweenProjects() throws Exception {
    assertThat(
      request(
        "PUT",
        "/worklogs/w1",
        json.createObjectNode().put("projectId", "missing")
      ).statusCode()
    ).isEqualTo(404);
    createProject("p1");
    createProject("p2");
    var log = body(
      request(
        "PUT",
        "/worklogs/w1",
        json.createObjectNode().put("projectId", "p1")
      )
    );
    assertThat(
      request(
        "PUT",
        "/worklogs/w1",
        ((ObjectNode) log).put("projectId", "p2")
      ).statusCode()
    ).isEqualTo(200);
  }

  @Test
  void invalidRequestsReturnKoreanErrorsAndDoNotSave() throws Exception {
    for (JsonNode invalid : List.of(
      json.createArrayNode(),
      project().put("name", ""),
      project().put("status", "잘못된 단계"),
      project().put("start", "2026-02-30"),
      project().put("start", "2026-12-04").put("end", "2026-12-01"),
      project().put("id", "different")
    )) {
      var response = request("PUT", "/projects/p1", invalid);
      assertThat(response.statusCode()).isEqualTo(400);
      assertThat(body(response).get("message").asString()).isNotBlank();
    }
    assertThat(request("GET", "/unknown", null).statusCode()).isEqualTo(404);
    assertThat(
      request("PUT", "/projects/bad.id", project()).statusCode()
    ).isEqualTo(400);
    assertThat(body(request("GET", "/projects", null)).size()).isZero();
  }

  @Test
  void projectWithStartTbdClearsStartDateAndOversizedDocumentIsRejected() throws Exception {
    var p = project().put("startTbd", true).put("start", "2026-12-04");
    assertThat(
      body(request("PUT", "/projects/p1", p))
        .get("start")
        .asString()
    ).isEmpty();
    var oversized = json
      .createObjectNode()
      .put("memo", "a".repeat(1024 * 1024 + 1));
    assertThat(
      request("PUT", "/settings/big", oversized).statusCode()
    ).isEqualTo(413);
    assertThat(request("GET", "/settings/big", null).statusCode()).isEqualTo(
      404
    );
  }

  @Test
  void photoUploadReturnsIdAndOriginalImageAndRejectsUnsupportedOrMissingFiles() throws Exception {
    byte[] png = Base64.getDecoder().decode(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6XcAAAAASUVORK5CYII="
    );
    var uploaded = upload(png, "image/png");
    assertThat(uploaded.statusCode()).isEqualTo(200);
    String id = body(uploaded).get("id").asString();
    var image = http.send(
      builder(uri("/photos/" + id))
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofByteArray()
    );
    assertThat(image.statusCode()).isEqualTo(200);
    assertThat(image.body()).isEqualTo(png);
    assertThat(image.headers().firstValue("content-type")).contains(
      "image/png"
    );
    assertThat(upload(png, "image/jpeg").statusCode()).isEqualTo(415);
    assertThat(
      upload(
        "not an image at all".getBytes(StandardCharsets.UTF_8),
        "image/png"
      ).statusCode()
    ).isEqualTo(415);
    assertThat(upload(new byte[0], "image/png").statusCode()).isEqualTo(400);
    assertThat(
      upload(new byte[20 * 1024 * 1024 + 1], "image/png").statusCode()
    ).isEqualTo(413);
    assertThat(
      request("GET", "/photos/not-a-photo", null).statusCode()
    ).isEqualTo(404);
  }

  @Test
  void malformedJsonAndMissingPhotoPartReturnClientErrors() throws Exception {
    var malformed = builder(uri("/projects/p1"))
      .header("Content-Type", "application/json")
      .PUT(HttpRequest.BodyPublishers.ofString("{broken"));
    assertThat(
      http
        .send(malformed.build(), HttpResponse.BodyHandlers.ofString())
        .statusCode()
    ).isEqualTo(400);
    var missingFile = builder(uri("/photos"))
      .header("Content-Type", "multipart/form-data; boundary=empty")
      .POST(HttpRequest.BodyPublishers.ofString("--empty--\r\n"));
    assertThat(
      http
        .send(missingFile.build(), HttpResponse.BodyHandlers.ofString())
        .statusCode()
    ).isEqualTo(400);
  }

  @Test
  void loginIsRequiredAndWrongPasswordIsRejected() throws Exception {
    cookies = new CookieManager();
    http = HttpClient.newBuilder().cookieHandler(cookies).build();
    assertThat(request("GET", "/health", null).statusCode()).isEqualTo(200);
    assertThat(request("GET", "/store", null).statusCode()).isEqualTo(401);
    assertThat(request("GET", "/photos/x", null).statusCode()).isEqualTo(401);
    request("GET", "/auth/me", null);
    var wrong = json
      .createObjectNode()
      .put("loginId", "test-admin")
      .put("password", "wrong-password");
    var res = request("POST", "/auth/login", wrong);
    assertThat(res.statusCode()).isEqualTo(401);
    assertThat(body(res).get("message").asString()).contains("비밀번호");
    // CSRF 토큰 없이 보낸 저장은 막힙니다.
    loginAs("test-admin");
    var noToken = HttpRequest.newBuilder(uri("/projects/p1"))
      .header("Content-Type", "application/json")
      .PUT(
        HttpRequest.BodyPublishers.ofString(json.writeValueAsString(project()))
      )
      .build();
    assertThat(
      http.send(noToken, HttpResponse.BodyHandlers.ofString()).statusCode()
    ).isEqualTo(403);
    assertThat(request("POST", "/auth/logout", null).statusCode()).isEqualTo(
      204
    );
    assertThat(request("GET", "/store", null).statusCode()).isEqualTo(401);
  }

  @Test
  void fieldRoleSeesNoMoneyAndCannotOverwriteIt() throws Exception {
    createProject("p1");
    var sch = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("trade", "목공")
      .put("wage", 250000)
      .put("workers", 2);
    assertThat(request("PUT", "/schedules/s1", sch).statusCode()).isEqualTo(
      200
    );
    var est = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("title", "견적");
    assertThat(request("PUT", "/estimates/e1", est).statusCode()).isEqualTo(
      200
    );
    accountService.create("test-field", "가짜 현장팀", "현장", PASSWORD);
    loginAs("test-field");
    var data = body(request("GET", "/store", null));
    assertThat(data.get("estimates").size()).isZero();
    assertThat(data.get("projects").get(0).has("contract")).isFalse();
    var mine = (ObjectNode) data.get("schedules").get(0);
    assertThat(mine.has("wage")).isFalse();
    assertThat(request("GET", "/estimates/e1", null).statusCode()).isEqualTo(
      403
    );
    // 현장 역할도 공정은 고칠 수 있고, 숨긴 일당은 서버 값 그대로 남습니다.
    mine.put("workers", 3).put("wage", 1);
    var saved = request("PUT", "/schedules/s1", mine);
    assertThat(saved.statusCode()).isEqualTo(200);
    assertThat(body(saved).has("wage")).isFalse();
    assertThat(
      request("PUT", "/projects/p2", project()).statusCode()
    ).isEqualTo(403);
    assertThat(request("PUT", "/estimates/e2", est).statusCode()).isEqualTo(
      403
    );
    loginAs("test-admin");
    var stored = body(request("GET", "/schedules/s1", null));
    assertThat(stored.get("workers").asInt()).isEqualTo(3);
    assertThat(stored.get("wage").asInt()).isEqualTo(250000);
  }

  @Test
  void viewerCannotWriteAndOnlyAdminDeletesProjectsAndManagesAccounts() throws Exception {
    var p = createProject("p1");
    accountService.create("test-view", "가짜 보기", "보기", PASSWORD);
    accountService.create("test-chief", "가짜 실장", "실장", PASSWORD);
    loginAs("test-view");
    assertThat(
      body(request("GET", "/store", null))
        .get("projects")
        .get(0)
        .has("contract")
    ).isTrue();
    assertThat(request("PUT", "/projects/p1", p).statusCode()).isEqualTo(403);
    assertThat(
      upload(
        new byte[] { (byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10 },
        "image/png"
      ).statusCode()
    ).isEqualTo(403);
    loginAs("test-chief");
    assertThat(request("PUT", "/projects/p1", p).statusCode()).isEqualTo(200);
    var latest = body(request("GET", "/projects/p1", null));
    assertThat(
      request("DELETE", versioned("/projects/p1", latest), null).statusCode()
    ).isEqualTo(403);
    assertThat(request("GET", "/accounts", null).statusCode()).isEqualTo(403);
    assertThat(
      request("PUT", "/settings/trades", json.createObjectNode()).statusCode()
    ).isEqualTo(403);
    loginAs("test-admin");
    var list = body(request("GET", "/accounts", null));
    assertThat(list.size()).isEqualTo(3);
    String chiefId = null;
    for (var a : list)
      if (a.get("loginId").asString().equals("test-chief")) chiefId = a
        .get("id")
        .asString();
    // 역할을 바꾸면 이미 로그인한 사람에게도 바로 적용됩니다.
    var change = json.createObjectNode().put("active", false);
    assertThat(
      request("PUT", "/accounts/" + chiefId, change).statusCode()
    ).isEqualTo(200);
    String adminId = null;
    for (var a : list)
      if (a.get("loginId").asString().equals("test-admin")) adminId = a
        .get("id")
        .asString();
    var demote = json.createObjectNode().put("role", "실장");
    assertThat(
      request("PUT", "/accounts/" + adminId, demote).statusCode()
    ).isEqualTo(400);
    var dup = json
      .createObjectNode()
      .put("loginId", "TEST-VIEW")
      .put("name", "중복")
      .put("role", "보기")
      .put("password", PASSWORD);
    assertThat(request("POST", "/accounts", dup).statusCode()).isEqualTo(400);
    var shortPw = json
      .createObjectNode()
      .put("loginId", "new-one")
      .put("name", "새 사람")
      .put("role", "보기")
      .put("password", "short");
    assertThat(request("POST", "/accounts", shortPw).statusCode()).isEqualTo(
      400
    );
    var wrong = json
      .createObjectNode()
      .put("loginId", "test-chief")
      .put("password", PASSWORD);
    cookies = new CookieManager();
    http = HttpClient.newBuilder().cookieHandler(cookies).build();
    request("GET", "/auth/me", null);
    assertThat(request("POST", "/auth/login", wrong).statusCode()).isEqualTo(
      401
    );
  }

  @Test
  void ownPasswordChangeNeedsCurrentPassword() throws Exception {
    var bad = json
      .createObjectNode()
      .put("current", "nope-nope")
      .put("next", "new-password-2");
    assertThat(request("POST", "/auth/password", bad).statusCode()).isEqualTo(
      400
    );
    var ok = json
      .createObjectNode()
      .put("current", PASSWORD)
      .put("next", "new-password-2");
    assertThat(request("POST", "/auth/password", ok).statusCode()).isEqualTo(
      204
    );
    var me = body(request("GET", "/auth/me", null));
    assertThat(me.get("role").asString()).isEqualTo("관리자");
    assertThat(me.has("passwordHash")).isFalse();
  }

  @Test
  void changesArePushedLiveAndMoneyChangesAreHiddenFromFieldRole() throws Exception {
    createProject("p1");
    accountService.create("test-field", "가짜 현장팀", "현장", PASSWORD);
    var adminHttp = http;
    var adminCookies = cookies;
    loginAs("test-field");
    var fieldEvents = openEvents();
    cookies = adminCookies;
    http = adminHttp;
    var adminEvents = openEvents();
    var est = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("title", "견적");
    assertThat(request("PUT", "/estimates/e1", est).statusCode()).isEqualTo(
      200
    );
    var sch = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("trade", "목공");
    assertThat(request("PUT", "/schedules/s1", sch).statusCode()).isEqualTo(
      200
    );
    var first = nextChange(adminEvents);
    assertThat(first.get("collection").asString()).isEqualTo("estimates");
    assertThat(first.get("op").asString()).isEqualTo("save");
    assertThat(first.has("title")).isFalse();
    // '현장' 역할은 견적 알림을 받지 않고 공정 알림부터 받습니다.
    var fieldFirst = nextChange(fieldEvents);
    assertThat(fieldFirst.get("collection").asString()).isEqualTo("schedules");
    assertThat(fieldFirst.get("id").asString()).isEqualTo("s1");
    var saved = body(request("GET", "/schedules/s1", null));
    assertThat(
      request("DELETE", versioned("/schedules/s1", saved), null).statusCode()
    ).isEqualTo(204);
    var gone = nextChange(fieldEvents);
    assertThat(gone.get("op").asString()).isEqualTo("delete");
    assertThat(gone.get("projectId").asString()).isEqualTo("p1");
  }

  @Test
  void typedDetailsPreserveDecimalsMissingEmptyNullAndRejectUnknownFieldsAtomically() throws Exception {
    createProject("p1");
    var estimate = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("title", "")
      .putNull("date");
    var items = estimate.putArray("items");
    items.addObject().put("qty", 2.5).put("price", 123.456);
    items.addObject().put("qty", "01.00").put("price", -50);
    items
      .addObject()
      .put("qty", new java.math.BigDecimal("0.12345678901234567890123456789"))
      .put("price", new java.math.BigDecimal("1234567890123456.123456789"));
    var response = request("PUT", "/estimates/e1", estimate);
    assertThat(response.statusCode()).isEqualTo(200);
    var saved = body(response);
    var loaded = body(request("GET", "/estimates/e1", null));
    assertThat(
      com.gozip.backend.migration.RelationalMigration.same(saved, loaded)
    ).isTrue();
    assertThat(loaded.path("title").asString()).isEmpty();
    assertThat(loaded.path("date").isNull()).isTrue();
    assertThat(loaded.has("marginRate")).isFalse();
    assertThat(
      jdbcTemplate.queryForObject(
        "SELECT unit_price FROM ERP_ESTIMATE_ITEMS WHERE estimate_id='e1' AND position=1",
        java.math.BigDecimal.class
      )
    ).isEqualByComparingTo("123.456");
    assertThat(
      jdbcTemplate.queryForObject(
        "SELECT unit_price FROM ERP_ESTIMATE_ITEMS WHERE estimate_id='e1' AND position=3",
        java.math.BigDecimal.class
      )
    ).isEqualByComparingTo("1234567890123456.123456789");
    var invalid = ((ObjectNode) saved).deepCopy();
    ((ObjectNode) invalid.path("items").get(1)).put("unknown", "가짜 값");
    assertThat(request("PUT", "/estimates/e1", invalid).statusCode()).isEqualTo(
      400
    );
    assertThat(
      com.gozip.backend.migration.RelationalMigration.same(
        saved,
        body(request("GET", "/estimates/e1", null))
      )
    ).isTrue();
    // 메타 버전을 갱신한 뒤 발생한 FK 오류도 업무 값·상세·버전을 함께 되돌려야 합니다.
    var brokenLink = ((ObjectNode) saved)
      .deepCopy()
      .put("quoteId", "missing-quote");
    assertThat(
      request("PUT", "/estimates/e1", brokenLink).statusCode()
    ).isEqualTo(409);
    assertThat(
      com.gozip.backend.migration.RelationalMigration.same(
        saved,
        body(request("GET", "/estimates/e1", null))
      )
    ).isTrue();
  }

  @Test
  void defectAndVisitSaveMoveAndDeleteAsOneTransaction() throws Exception {
    createProject("p1");
    createProject("p2");
    var defect = json
      .createObjectNode()
      .put("projectId", "p1")
      .put("visitDate", "2026-12-04")
      .put("addSchedule", true)
      .put("content", "가짜 하자")
      .put("trade", "목공");
    var result = request("PUT", "/defects/d1", defect);
    assertThat(result.statusCode()).isEqualTo(200);
    var saved = (ObjectNode) body(result);
    String sid = saved.path("scheduleId").asString();
    assertThat(sid).isNotBlank();
    var schedule = body(request("GET", "/schedules/" + sid, null));
    assertThat(schedule.path("defectId").asString()).isEqualTo("d1");
    assertThat(
      request(
        "PUT",
        "/schedules/duplicate",
        json.createObjectNode().put("projectId", "p1").put("defectId", "d1")
      ).statusCode()
    ).isEqualTo(409);
    assertThat(
      request(
        "PUT",
        "/defects/d1",
        saved.deepCopy().put("projectId", "p2")
      ).statusCode()
    ).isEqualTo(200);
    assertThat(
      body(request("GET", "/schedules/" + sid, null))
        .path("projectId")
        .asString()
    ).isEqualTo("p2");
    assertThat(
      request("PUT", "/schedules/" + sid, schedule).statusCode()
    ).isEqualTo(409);
    var latest = body(request("GET", "/defects/d1", null));
    assertThat(
      request("DELETE", versioned("/defects/d1", latest), null).statusCode()
    ).isEqualTo(204);
    assertThat(
      request("GET", "/schedules/" + sid, null).statusCode()
    ).isEqualTo(404);
  }

  @Test
  void sharedQuoteProtectsProjectDeletionAndScheduleDeletionUpdatesDefectVersion() throws Exception {
    var project = createProject("p1");
    createProject("p2");
    request(
      "PUT",
      "/quotes/q1",
      json.createObjectNode().put("projectId", "p1")
    );
    var estimate = body(
      request(
        "PUT",
        "/estimates/e1",
        json.createObjectNode().put("projectId", "p2").put("quoteId", "q1")
      )
    );
    assertThat(
      request("DELETE", versioned("/projects/p1", project), null).statusCode()
    ).isEqualTo(409);
    assertThat(request("GET", "/projects/p1", null).statusCode()).isEqualTo(
      200
    );
    request("DELETE", versioned("/estimates/e1", estimate), null);
    var defect = body(
      request(
        "PUT",
        "/defects/d1",
        json.createObjectNode().put("projectId", "p1")
      )
    );
    var schedule = body(
      request(
        "PUT",
        "/schedules/s1",
        json.createObjectNode().put("projectId", "p1").put("defectId", "d1")
      )
    );
    assertThat(request("PUT", "/defects/d1", defect).statusCode()).isEqualTo(
      409
    );
    var before = body(request("GET", "/defects/d1", null));
    request("DELETE", versioned("/schedules/s1", schedule), null);
    var after = body(request("GET", "/defects/d1", null));
    assertThat(after.has("scheduleId")).isFalse();
    assertThat(after.path("updatedAt")).isNotEqualTo(before.path("updatedAt"));
    assertThat(
      request("DELETE", versioned("/projects/p1", project), null).statusCode()
    ).isEqualTo(204);
  }

  private java.io.BufferedReader openEvents() throws Exception {
    var res = http.send(
      builder(uri("/events"))
        .header("Accept", "text/event-stream")
        .GET()
        .build(),
      HttpResponse.BodyHandlers.ofInputStream()
    );
    assertThat(res.statusCode()).isEqualTo(200);
    var reader = new java.io.BufferedReader(
      new java.io.InputStreamReader(res.body(), StandardCharsets.UTF_8)
    );
    assertThat(reader.readLine()).isEqualTo("event:ready");
    return reader;
  }

  private JsonNode nextChange(java.io.BufferedReader reader) throws Exception {
    var result = CompletableFuture.supplyAsync(() -> {
      try {
        String line;
        boolean change = false;
        while ((line = reader.readLine()) != null) {
          if (line.equals("event:change")) change = true;
          else if (change && line.startsWith("data:")) return line.substring(5);
        }
        return null;
      } catch (java.io.IOException e) {
        throw new RuntimeException(e);
      }
    });
    return json.readTree(result.get(10, java.util.concurrent.TimeUnit.SECONDS));
  }

  private ObjectNode project() {
    return json
      .createObjectNode()
      .put("name", "가짜 현장")
      .put("status", "상담")
      .put("contract", 12345000);
  }

  private ObjectNode createProject(String id) throws Exception {
    var response = request("PUT", "/projects/" + id, project());
    assertThat(response.statusCode()).isEqualTo(200);
    return (ObjectNode) body(response);
  }

  private String versioned(String path, JsonNode row) {
    return (
      path +
      "?updatedAt=" +
      URLEncoder.encode(row.get("updatedAt").asString(), StandardCharsets.UTF_8)
    );
  }

  private int putUnchecked(String path, JsonNode row) {
    try {
      return request("PUT", path, row).statusCode();
    } catch (Exception e) {
      throw new RuntimeException(e);
    }
  }

  private URI uri(String path) {
    return URI.create("http://127.0.0.1:" + port + "/api" + path);
  }

  private JsonNode body(HttpResponse<String> response) {
    return json.readTree(response.body());
  }

  private HttpResponse<String> request(
    String method,
    String path,
    JsonNode row
  ) throws Exception {
    var request = builder(uri(path))
      .header("Content-Type", "application/json")
      .method(
        method,
        row == null
          ? HttpRequest.BodyPublishers.noBody()
          : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(row))
      );
    return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<String> upload(
    byte[] bytes,
    String contentType
  ) throws Exception {
    byte[] before = (
      "--photo-boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.png\"\r\nContent-Type: " +
      contentType +
      "\r\n\r\n"
    ).getBytes(StandardCharsets.UTF_8);
    byte[] after = "\r\n--photo-boundary--\r\n".getBytes(
      StandardCharsets.UTF_8
    );
    var publisher = HttpRequest.BodyPublishers.ofByteArrays(
      List.of(before, bytes, after)
    );
    return http.send(
      builder(uri("/photos"))
        .header("Content-Type", "multipart/form-data; boundary=photo-boundary")
        .POST(publisher)
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
  }
}
