package com.gozip.backend.auth;

import com.gozip.backend.common.ApiException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountService {

  static final int MAX_FAILS = 5;
  static final long LOCK_MILLIS = 5 * 60 * 1000;
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  private final AccountRepository accounts;
  private final PasswordEncoder encoder;
  // 아이디별 로그인 실패 횟수. 5번 틀리면 5분 동안 막습니다(서버를 다시 켜면 초기화).
  private final Map<String, Integer> fails = new ConcurrentHashMap<>();
  private final Map<String, Long> lockedUntil = new ConcurrentHashMap<>();
  // 아이디가 없을 때도 비밀번호 확인 시간을 비슷하게 맞춥니다.
  private final String dummyHash;

  public record AccountView(
    String id,
    String loginId,
    String name,
    String role,
    boolean active,
    String createdAt,
    String lastSeen
  ) {}

  public AccountService(AccountRepository accounts, PasswordEncoder encoder) {
    this.accounts = accounts;
    this.encoder = encoder;
    this.dummyHash = encoder.encode("gozip-dummy-password");
  }

  @Transactional
  public CurrentAccount login(String loginId, String password) {
    String key = normalizeLogin(loginId);
    Long until = lockedUntil.get(key);
    if (until != null && until > System.currentTimeMillis()) {
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        "비밀번호를 여러 번 틀려서 잠시 막았습니다. 5분 뒤에 다시 해 주세요."
      );
    }
    Optional<Account> found = key.isEmpty()
      ? Optional.empty()
      : accounts.findByLoginId(key);
    String given = password == null ? "" : password;
    boolean ok;
    if (found.isPresent()) ok = encoder.matches(
      given,
      found.get().passwordHash
    );
    else {
      encoder.matches(given, dummyHash);
      ok = false;
    }
    if (!ok || !found.get().active) {
      int n = fails.merge(key, 1, Integer::sum);
      if (n >= MAX_FAILS) {
        lockedUntil.put(key, System.currentTimeMillis() + LOCK_MILLIS);
        fails.remove(key);
      }
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        ok
          ? "사용이 중지된 계정입니다. 관리자에게 문의해 주세요."
          : "아이디 또는 비밀번호가 맞지 않습니다."
      );
    }
    fails.remove(key);
    lockedUntil.remove(key);
    Account a = found.get();
    a.lastSeen = LocalDate.now(SEOUL).toString();
    return CurrentAccount.of(a);
  }

  // 요청마다 부릅니다. 없거나 사용 중지된 계정이면 null.
  @Transactional
  public CurrentAccount refresh(String id) {
    var a = accounts.findById(id).orElse(null);
    if (a == null || !a.active) return null;
    String today = LocalDate.now(SEOUL).toString();
    if (!today.equals(a.lastSeen)) a.lastSeen = today;
    return CurrentAccount.of(a);
  }

  @Transactional(readOnly = true)
  public List<AccountView> list() {
    return accounts
      .findAllByOrderByCreatedAt()
      .stream()
      .map(this::view)
      .toList();
  }

  @Transactional
  public AccountView create(
    String loginId,
    String name,
    String role,
    String password
  ) {
    String key = checkLogin(loginId);
    checkRole(role);
    checkPassword(password);
    if (accounts.findByLoginId(key).isPresent()) bad(
      "이미 쓰고 있는 아이디입니다."
    );
    var a = new Account(
      UUID.randomUUID().toString(),
      key,
      checkName(name),
      encoder.encode(password),
      role
    );
    accounts.saveAndFlush(a);
    return view(a);
  }

  @Transactional
  public AccountView update(
    CurrentAccount me,
    String id,
    String name,
    String role,
    Boolean active
  ) {
    var a = accounts.findById(id).orElseThrow(this::missing);
    if (name != null) a.name = checkName(name);
    if (role != null) {
      checkRole(role);
      if (me.id().equals(id) && !role.equals(a.role)) bad(
        "내 역할은 직접 바꿀 수 없습니다. 다른 관리자에게 부탁해 주세요."
      );
      a.role = role;
    }
    if (active != null) {
      if (me.id().equals(id) && !active) bad(
        "내 계정은 직접 중지할 수 없습니다."
      );
      a.active = active;
    }
    accounts.flush();
    if (accounts.countByRoleAndActive("관리자", true) == 0) bad(
      "관리자가 한 명은 있어야 합니다."
    );
    return view(a);
  }

  @Transactional
  public void resetPassword(String id, String password) {
    checkPassword(password);
    var a = accounts.findById(id).orElseThrow(this::missing);
    a.passwordHash = encoder.encode(password);
  }

  @Transactional
  public void changeOwnPassword(
    CurrentAccount me,
    String current,
    String next
  ) {
    var a = accounts.findById(me.id()).orElseThrow(this::missing);
    if (!encoder.matches(current == null ? "" : current, a.passwordHash)) bad(
      "지금 비밀번호가 맞지 않습니다."
    );
    checkPassword(next);
    a.passwordHash = encoder.encode(next);
  }

  // 계정이 하나도 없을 때만 첫 관리자를 만듭니다.
  @Transactional
  public boolean createFirstAdmin(String loginId, String password) {
    if (accounts.count() > 0) return false;
    create(loginId, "관리자", "관리자", password);
    return true;
  }

  private AccountView view(Account a) {
    return new AccountView(
      a.id,
      a.loginId,
      a.name,
      a.role,
      a.active,
      a.createdAt,
      a.lastSeen == null ? "" : a.lastSeen
    );
  }

  static String normalizeLogin(String loginId) {
    return loginId == null
      ? ""
      : loginId.trim().toLowerCase(java.util.Locale.ROOT);
  }

  private String checkLogin(String loginId) {
    String key = normalizeLogin(loginId);
    if (!key.matches("[a-z0-9._-]{3,40}")) bad(
      "아이디는 영문 소문자·숫자·점·밑줄·하이픈으로 3~40자로 정해 주세요."
    );
    return key;
  }

  private String checkName(String name) {
    String n = name == null ? "" : name.trim();
    if (n.isEmpty() || n.length() > 40) bad("이름을 1~40자로 입력해 주세요.");
    return n;
  }

  private void checkRole(String role) {
    if (!Perm.ROLES.contains(role)) bad("역할을 확인해 주세요.");
  }

  private void checkPassword(String password) {
    if (
      password == null || password.length() < 8 || password.length() > 72
    ) bad("비밀번호는 8~72자로 정해 주세요.");
  }

  private ApiException missing() {
    return new ApiException(HttpStatus.NOT_FOUND, "계정을 찾을 수 없습니다.");
  }

  private void bad(String message) {
    throw new ApiException(HttpStatus.BAD_REQUEST, message);
  }
}
