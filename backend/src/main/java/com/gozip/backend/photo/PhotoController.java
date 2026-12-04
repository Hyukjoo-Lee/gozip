package com.gozip.backend.photo;

import com.gozip.backend.auth.CurrentAccount;
import com.gozip.backend.auth.Perm;
import com.gozip.backend.common.ApiException;
import java.io.IOException;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

// 로그인한 사람만 봅니다. 올리기는 무언가를 입력할 수 있는 역할만 합니다.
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
    if (
      !Perm.canWriteAnything(CurrentAccount.get().role())
    ) throw new ApiException(
      HttpStatus.FORBIDDEN,
      "이 작업을 할 권한이 없습니다. 관리자에게 권한을 요청하세요."
    );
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
