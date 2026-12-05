package com.gozip.backend.store;

import com.gozip.backend.auth.AccountService;
import com.gozip.backend.auth.CurrentAccount;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

// 실시간 반영: 열린 화면마다 연결 하나(SSE)를 두고, 기록이 바뀌면 "무엇이 바뀌었다"만 보냅니다.
// 금액을 못 보는 사람에게는 견적·수금·원가 기록의 알림도 보내지 않습니다.
@Component
public class ChangeStream {

  // 연결은 30분마다 끊고 화면이 다시 붙습니다(오래된 연결 정리). 다시 붙을 때 화면은 전체를 새로 읽습니다.
  static final long TIMEOUT_MILLIS = 30 * 60 * 1000L;
  static final int MAX_CONNECTIONS = 300;

  private record Sub(SseEmitter emitter, String accountId) {}

  private final CopyOnWriteArrayList<Sub> subs = new CopyOnWriteArrayList<>();
  private final AccountService accounts;

  public ChangeStream(AccountService accounts) {
    this.accounts = accounts;
  }

  public SseEmitter subscribe(CurrentAccount me) {
    SseEmitter emitter = new SseEmitter(TIMEOUT_MILLIS);
    if (subs.size() >= MAX_CONNECTIONS) {
      emitter.complete();
      return emitter;
    }
    Sub sub = new Sub(emitter, me.id());
    subs.add(sub);
    emitter.onCompletion(() -> subs.remove(sub));
    emitter.onTimeout(() -> {
      subs.remove(sub);
      emitter.complete();
    });
    emitter.onError(e -> subs.remove(sub));
    try {
      // 연결되자마자 한 번 보내야 중간 프록시가 응답을 붙잡고 있지 않습니다.
      emitter.send(SseEmitter.event().name("ready").data("ok"));
    } catch (IOException e) {
      subs.remove(sub);
    }
    return emitter;
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
  public void onChange(ChangeEvent change) {
    // 알림마다 계정을 다시 읽어 역할 변경·사용 중지를 반영합니다(같은 사람 연결이 여러 개면 한 번만).
    Map<String, CurrentAccount> who = new HashMap<>();
    for (Sub sub : subs) {
      CurrentAccount me = who.computeIfAbsent(sub.accountId(), id ->
        accounts.refresh(id)
      );
      if (me == null) {
        drop(sub);
        continue;
      }
      if (!Access.canRead(me, change.collection())) continue;
      send(
        sub,
        SseEmitter.event()
          .name("change")
          .data(change, MediaType.APPLICATION_JSON)
      );
    }
  }

  // 25초마다 빈 신호를 보내 연결이 끊기지 않게 하고, 닫힌 연결을 치웁니다.
  @Scheduled(fixedRate = 25_000)
  public void heartbeat() {
    for (Sub sub : subs) send(sub, SseEmitter.event().comment("ping"));
  }

  int connections() {
    return subs.size();
  }

  private void send(Sub sub, SseEmitter.SseEventBuilder event) {
    try {
      sub.emitter().send(event);
    } catch (IOException | IllegalStateException e) {
      drop(sub);
    }
  }

  private void drop(Sub sub) {
    subs.remove(sub);
    try {
      sub.emitter().complete();
    } catch (IllegalStateException ignored) {
      // 이미 닫힘
    }
  }
}
