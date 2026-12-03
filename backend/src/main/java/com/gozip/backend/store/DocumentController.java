package com.gozip.backend.store;

import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

// 로그인·권한 구현 전에는 로컬 개발/테스트에서만 저장 API를 엽니다.
@Profile({ "dev", "test" })
@RestController
@RequestMapping("/api")
public class DocumentController {

  private final DocumentService store;

  public DocumentController(DocumentService store) {
    this.store = store;
  }

  @GetMapping("/store")
  public Map<String, List<ObjectNode>> snapshot() {
    return store.snapshot();
  }

  @GetMapping("/{collection}")
  public List<ObjectNode> list(@PathVariable String collection) {
    return store.list(collection);
  }

  @GetMapping("/{collection}/{id}")
  public ObjectNode get(
    @PathVariable String collection,
    @PathVariable String id
  ) {
    return store.get(collection, id);
  }

  @PutMapping("/{collection}/{id}")
  public ObjectNode save(
    @PathVariable String collection,
    @PathVariable String id,
    @RequestBody JsonNode row
  ) {
    return store.save(collection, id, row);
  }

  @DeleteMapping("/{collection}/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(
    @PathVariable String collection,
    @PathVariable String id,
    @RequestParam(defaultValue = "") String updatedAt
  ) {
    store.delete(collection, id, updatedAt);
  }
}
