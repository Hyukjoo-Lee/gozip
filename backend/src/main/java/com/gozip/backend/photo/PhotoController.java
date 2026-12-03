package com.gozip.backend.photo;

import java.io.IOException;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Profile({ "dev", "test" })
@RestController
@RequestMapping("/api/photos")
public class PhotoController {

  private final PhotoStorage storage;

  public PhotoController(PhotoStorage storage) {
    this.storage = storage;
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public Map<String, String> upload(
    @RequestParam("file") MultipartFile file
  ) throws IOException {
    return Map.of("id", storage.save(file));
  }

  @GetMapping("/{id}")
  public ResponseEntity<Resource> get(@PathVariable String id) {
    var photo = storage.get(id);
    return ResponseEntity.ok()
      .contentType(MediaType.parseMediaType(photo.contentType()))
      .header("X-Content-Type-Options", "nosniff")
      .cacheControl(CacheControl.noStore())
      .body(photo.resource());
  }
}
