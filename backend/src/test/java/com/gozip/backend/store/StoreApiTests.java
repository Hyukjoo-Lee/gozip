package com.gozip.backend.store;

import static org.assertj.core.api.Assertions.assertThat;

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

  private final HttpClient http = HttpClient.newHttpClient();

  @BeforeEach
  void clearFakeRecords() {
    documents.deleteAll();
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
          json.createObjectNode().put("projectId", "p1").put("trashed", true)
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
      .put("source", "가".repeat(32000));
    quote.putArray("items").addObject().put("qty", 3.3).put("price", 12345);
    var response = request("PUT", "/quotes/q1", quote);
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(body(request("GET", "/quotes/q1", null)).get("items")).isEqualTo(
      quote.get("items")
    );
    assertThat(
      body(request("GET", "/quotes/q1", null))
        .get("source")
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
      HttpRequest.newBuilder(uri("/photos/" + id))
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
    var malformed = HttpRequest.newBuilder(uri("/projects/p1"))
      .header("Content-Type", "application/json")
      .PUT(HttpRequest.BodyPublishers.ofString("{broken"));
    assertThat(
      http
        .send(malformed.build(), HttpResponse.BodyHandlers.ofString())
        .statusCode()
    ).isEqualTo(400);
    var missingFile = HttpRequest.newBuilder(uri("/photos"))
      .header("Content-Type", "multipart/form-data; boundary=empty")
      .POST(HttpRequest.BodyPublishers.ofString("--empty--\r\n"));
    assertThat(
      http
        .send(missingFile.build(), HttpResponse.BodyHandlers.ofString())
        .statusCode()
    ).isEqualTo(400);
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
    var request = HttpRequest.newBuilder(uri(path))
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
      HttpRequest.newBuilder(uri("/photos"))
        .header("Content-Type", "multipart/form-data; boundary=photo-boundary")
        .POST(publisher)
        .build(),
      HttpResponse.BodyHandlers.ofString()
    );
  }
}
