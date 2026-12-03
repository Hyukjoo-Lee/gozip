package com.gozip.backend.photo;

import com.gozip.backend.common.ApiException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class PhotoStorage {

  private static final int LIMIT = 20 * 1024 * 1024;
  private static final Map<String, String> TYPES = Map.of(
    "jpg",
    "image/jpeg",
    "png",
    "image/png",
    "gif",
    "image/gif",
    "webp",
    "image/webp"
  );
  private final Path directory;

  public record Photo(Resource resource, String contentType) {}

  public PhotoStorage(@Value("${gozip.photos-directory}") String directory) {
    this.directory = Path.of(directory).toAbsolutePath().normalize();
  }

  public String save(MultipartFile file) throws IOException {
    if (file.isEmpty()) throw new ApiException(
      HttpStatus.BAD_REQUEST,
      "사진을 선택해 주세요."
    );
    if (file.getSize() > LIMIT) throw new ApiException(
      HttpStatus.PAYLOAD_TOO_LARGE,
      "사진이 너무 큽니다(20MB 이하)."
    );
    byte[] header;
    try (InputStream input = file.getInputStream()) {
      header = input.readNBytes(12);
    }
    String extension = extension(header);
    if (
      extension == null || !TYPES.get(extension).equals(file.getContentType())
    ) {
      throw new ApiException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        "올릴 수 없는 사진 형식입니다."
      );
    }
    Files.createDirectories(directory);
    String id = UUID.randomUUID().toString();
    Path temporary = Files.createTempFile(directory, "upload-", ".tmp");
    try {
      try (
        InputStream input = file.getInputStream();
        var output = Files.newOutputStream(temporary)
      ) {
        long written = input.transferTo(output);
        if (written > LIMIT) throw new ApiException(
          HttpStatus.PAYLOAD_TOO_LARGE,
          "사진이 너무 큽니다(20MB 이하)."
        );
      }
      Files.move(
        temporary,
        directory.resolve(id + "." + extension),
        StandardCopyOption.ATOMIC_MOVE
      );
    } finally {
      Files.deleteIfExists(temporary);
    }
    return id;
  }

  public Photo get(String id) {
    if (
      !id.matches(
        "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
      )
    ) missing();
    for (var entry : TYPES.entrySet()) {
      Path path = directory.resolve(id + "." + entry.getKey());
      if (Files.isRegularFile(path)) return new Photo(
        new FileSystemResource(path),
        entry.getValue()
      );
    }
    return missing();
  }

  private Photo missing() {
    throw new ApiException(HttpStatus.NOT_FOUND, "사진을 찾을 수 없습니다.");
  }

  private String extension(byte[] h) {
    if (h.length < 12) return null;
    if (
      (h[0] & 255) == 255 && (h[1] & 255) == 216 && (h[2] & 255) == 255
    ) return "jpg";
    if (
      Arrays.equals(Arrays.copyOf(h, 8), new byte[] {
        (byte) 137,
        80,
        78,
        71,
        13,
        10,
        26,
        10,
      })
    ) return "png";
    String prefix = new String(h, java.nio.charset.StandardCharsets.ISO_8859_1);
    if (
      prefix.startsWith("GIF87a") || prefix.startsWith("GIF89a")
    ) return "gif";
    if (
      prefix.startsWith("RIFF") && prefix.substring(8, 12).equals("WEBP")
    ) return "webp";
    return null;
  }
}
