package com.gozip.backend.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.filter.OncePerRequestFilter;

// 로그인은 서버 세션(쿠키)으로 합니다. 같은 주소에서 화면과 /api를 함께 제공하므로 CORS는 쓰지 않습니다.
// 화면에서 막는 것과 별개로, 권한 확인은 각 API에서 다시 합니다(CurrentAccount.require).
@Configuration
public class SecurityConfig {

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  SecurityFilterChain api(
    HttpSecurity http,
    AccountService accounts,
    SecurityContextRepository contexts
  ) throws Exception {
    http
      .securityContext(c -> c.securityContextRepository(contexts))
      // 쿠키 CSRF 토큰(XSRF-TOKEN)을 받아 X-XSRF-TOKEN 헤더로 돌려보내야 저장할 수 있습니다.
      .csrf(c -> c.spa())
      .authorizeHttpRequests(a ->
        a
          .requestMatchers("/api/health", "/api/auth/login", "/api/auth/me")
          .permitAll()
          .requestMatchers("/api/**")
          .authenticated()
          .anyRequest()
          .permitAll()
      )
      .exceptionHandling(e ->
        e
          .authenticationEntryPoint((req, res, ex) ->
            json(res, 401, "UNAUTHORIZED", "로그인해 주세요.")
          )
          .accessDeniedHandler((req, res, ex) ->
            json(res, 403, "FORBIDDEN", "화면을 새로 고친 뒤 다시 해 주세요.")
          )
      )
      .formLogin(f -> f.disable())
      .httpBasic(b -> b.disable())
      .logout(l -> l.disable())
      .requestCache(r -> r.disable())
      .addFilterAfter(
        new CurrentAccountFilter(accounts),
        SecurityContextHolderFilter.class
      )
      .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class);
    return http.build();
  }

  static void json(
    HttpServletResponse res,
    int status,
    String code,
    String message
  ) throws IOException {
    res.setStatus(status);
    res.setContentType("application/json;charset=UTF-8");
    res
      .getWriter()
      .write("{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
  }

  // 세션에는 계정 번호만 둡니다. 요청마다 DB에서 계정을 다시 읽어 역할·사용 중지를 바로 반영합니다.
  static final class CurrentAccountFilter extends OncePerRequestFilter {

    private final AccountService accounts;

    CurrentAccountFilter(AccountService accounts) {
      this.accounts = accounts;
    }

    @Override
    protected void doFilterInternal(
      HttpServletRequest req,
      HttpServletResponse res,
      FilterChain chain
    ) throws ServletException, IOException {
      var auth = SecurityContextHolder.getContext().getAuthentication();
      if (auth != null && auth.getPrincipal() instanceof String id) {
        CurrentAccount me = accounts.refresh(id);
        if (me == null) {
          SecurityContextHolder.clearContext();
          var session = req.getSession(false);
          if (session != null) session.invalidate();
        } else {
          SecurityContextHolder.setContext(
            new SecurityContextImpl(
              UsernamePasswordAuthenticationToken.authenticated(
                me,
                null,
                List.of(new SimpleGrantedAuthority("ROLE_USER"))
              )
            )
          );
        }
      }
      chain.doFilter(req, res);
    }
  }

  // 화면이 처음 열릴 때부터 CSRF 쿠키를 받을 수 있게 토큰을 매번 꺼내 둡니다.
  static final class CsrfCookieFilter extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(
      HttpServletRequest req,
      HttpServletResponse res,
      FilterChain chain
    ) throws ServletException, IOException {
      var token = (CsrfToken) req.getAttribute(CsrfToken.class.getName());
      if (token != null) token.getToken();
      chain.doFilter(req, res);
    }
  }
}
