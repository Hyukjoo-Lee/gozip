package com.gozip.backend.store;

import com.gozip.backend.auth.CurrentAccount;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

// 로그인한 사람만 씁니다(SecurityConfig). 권한은 DocumentService에서 기록 종류별로 확인합니다.
@RestController
@RequestMapping("/api")
public class DocumentController {

  private final DocumentService store;

  public DocumentController(DocumentService store) {
    this.store = store;
  }

  @GetMapping("/store")
  public Map<String, List<ObjectNode>> snapshot() {
    return store.snapshot(CurrentAccount.get());
  }

  @GetMapping("/{collection}")
  public List<ObjectNode> list(@PathVariable String collection) {
    return store.list(CurrentAccount.get(), collection);
  }

  @GetMapping("/{collection}/{id}")
  public ObjectNode get(
    @PathVariable String collection,
    @PathVariable String id
  ) {
    return store.get(CurrentAccount.get(), collection, id);
  }

  @PutMapping("/{collection}/{id}")
  public ObjectNode save(
    @PathVariable String collection,
    @PathVariable String id,
    @RequestBody JsonNode row
  ) {
    return store.save(CurrentAccount.get(), collection, id, row);
  }

  @DeleteMapping("/{collection}/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(
    @PathVariable String collection,
    @PathVariable String id,
    @RequestParam(defaultValue = "") String updatedAt
  ) {
    store.delete(CurrentAccount.get(), collection, id, updatedAt);
  }
}
