package com.gozip.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  private final AccountService accounts;
  private final SecurityContextRepository contexts;

  public AuthController(
    AccountService accounts,
    SecurityContextRepository contexts
  ) {
    this.accounts = accounts;
    this.contexts = contexts;
  }

  public record LoginRequest(String loginId, String password) {}

  public record PasswordRequest(String current, String next) {}

  @PostMapping("/login")
  public CurrentAccount login(
    @RequestBody LoginRequest body,
    HttpServletRequest req,
    HttpServletResponse res
  ) {
    CurrentAccount me = accounts.login(body.loginId(), body.password());
    // 로그인 전 세션을 버리고 새 세션을 만듭니다(세션 고정 공격 방지).
    var old = req.getSession(false);
    if (old != null) old.invalidate();
    req.getSession(true);
    // 세션에는 계정 번호만 저장합니다.
    var ctx = new SecurityContextImpl(
      UsernamePasswordAuthenticationToken.authenticated(
        me.id(),
        null,
        List.of(new SimpleGrantedAuthority("ROLE_USER"))
      )
    );
    SecurityContextHolder.setContext(ctx);
    contexts.saveContext(ctx, req, res);
    return me;
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(HttpServletRequest req) {
    var session = req.getSession(false);
    if (session != null) session.invalidate();
    SecurityContextHolder.clearContext();
    return ResponseEntity.noContent().build();
  }

  // 로그인 안 했으면 401. 화면은 이걸로 로그인 창을 띄울지 정합니다.
  @GetMapping("/me")
  public ResponseEntity<CurrentAccount> me() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth != null && auth.getPrincipal() instanceof CurrentAccount a) {
      return ResponseEntity.ok(a);
    }
    return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
  }

  @PostMapping("/password")
  public ResponseEntity<Void> changePassword(
    @RequestBody PasswordRequest body
  ) {
    accounts.changeOwnPassword(
      CurrentAccount.get(),
      body.current(),
      body.next()
    );
    return ResponseEntity.noContent().build();
  }
}
