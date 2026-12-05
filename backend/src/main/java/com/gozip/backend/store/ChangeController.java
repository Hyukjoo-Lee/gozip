package com.gozip.backend.store;

import com.gozip.backend.auth.CurrentAccount;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
public class ChangeController {

  private final ChangeStream stream;

  public ChangeController(ChangeStream stream) {
    this.stream = stream;
  }

  // 화면은 EventSource('/api/events')로 연결합니다. 로그인한 사람만.
  @GetMapping(
    value = "/api/events",
    produces = MediaType.TEXT_EVENT_STREAM_VALUE
  )
  public SseEmitter events() {
    return stream.subscribe(CurrentAccount.get());
  }
}
