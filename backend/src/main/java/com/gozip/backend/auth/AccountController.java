package com.gozip.backend.auth;

import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

// '사용자·권한' 화면용. 관리자(users 권한)만 씁니다.
@RestController
@RequestMapping("/api/accounts")
public class AccountController {

  private final AccountService accounts;

  public AccountController(AccountService accounts) {
    this.accounts = accounts;
  }

  public record CreateRequest(
    String loginId,
    String name,
    String role,
    String password
  ) {}

  public record UpdateRequest(String name, String role, Boolean active) {}

  public record PasswordRequest(String password) {}

  @GetMapping
  public List<AccountService.AccountView> list() {
    CurrentAccount.get().require("users");
    return accounts.list();
  }

  @PostMapping
  public AccountService.AccountView create(@RequestBody CreateRequest body) {
    CurrentAccount.get().require("users");
    return accounts.create(
      body.loginId(),
      body.name(),
      body.role(),
      body.password()
    );
  }

  @PutMapping("/{id}")
  public AccountService.AccountView update(
    @PathVariable String id,
    @RequestBody UpdateRequest body
  ) {
    var me = CurrentAccount.get();
    me.require("users");
    return accounts.update(me, id, body.name(), body.role(), body.active());
  }

  @PostMapping("/{id}/password")
  public ResponseEntity<Void> resetPassword(
    @PathVariable String id,
    @RequestBody PasswordRequest body
  ) {
    CurrentAccount.get().require("users");
    accounts.resetPassword(id, body.password());
    return ResponseEntity.noContent().build();
  }
}
