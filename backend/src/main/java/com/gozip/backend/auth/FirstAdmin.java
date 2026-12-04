package com.gozip.backend.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

// 계정이 하나도 없을 때, 환경 변수 GOZIP_ADMIN_LOGIN / GOZIP_ADMIN_PASSWORD로 첫 관리자를 만듭니다.
// 비밀번호는 코드·git·로그에 남기지 않습니다.
@Component
class FirstAdmin implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(FirstAdmin.class);
  private final AccountService accounts;
  private final String login;
  private final String password;

  FirstAdmin(
    AccountService accounts,
    @Value("${gozip.admin.login:}") String login,
    @Value("${gozip.admin.password:}") String password
  ) {
    this.accounts = accounts;
    this.login = login;
    this.password = password;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (login.isBlank() || password.isBlank()) return;
    if (accounts.createFirstAdmin(login, password)) log.info(
      "첫 관리자 계정을 만들었습니다: {}",
      login
    );
  }
}
