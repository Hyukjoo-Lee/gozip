package com.gozip.backend.auth;

import com.gozip.backend.common.ApiException;
import java.io.Serializable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;

// 지금 요청을 보낸 사람. 요청마다 DB에서 다시 읽으므로 역할 변경·사용 중지가 바로 반영됩니다.
public record CurrentAccount(
  String id,
  String loginId,
  String name,
  String role
) implements Serializable {
  public boolean has(String key) {
    return Perm.has(role, key);
  }

  public void require(String key) {
    if (!has(key)) throw new ApiException(
      HttpStatus.FORBIDDEN,
      "이 작업을 할 권한이 없습니다. 관리자에게 권한을 요청하세요."
    );
  }

  public static CurrentAccount get() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (
      auth != null && auth.getPrincipal() instanceof CurrentAccount a
    ) return a;
    throw new ApiException(HttpStatus.UNAUTHORIZED, "로그인해 주세요.");
  }

  static CurrentAccount of(Account a) {
    return new CurrentAccount(a.id, a.loginId, a.name, a.role);
  }
}
