package com.gozip.backend.auth;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.type.NumericBooleanConverter;

// 로그인 계정. 역할은 관리자·실장·현장·보기 중 하나입니다.
@Entity
@Table(name = "erp_accounts")
public class Account {

  @Id
  @Column(name = "account_id", length = 36)
  String id;

  @Column(name = "login_id", nullable = false, length = 40, unique = true)
  String loginId;

  @Column(name = "display_name", nullable = false, length = 40)
  String name;

  @Column(name = "password_hash", nullable = false, length = 100)
  String passwordHash;

  @Column(name = "role_name", nullable = false, length = 10)
  String role;

  // DB에는 1(사용) / 0(중지)로 저장합니다.
  @Column(nullable = false)
  @Convert(converter = NumericBooleanConverter.class)
  boolean active;

  @Column(name = "created_at", nullable = false, length = 40)
  String createdAt;

  @Column(name = "last_seen", length = 10)
  String lastSeen;

  @Version
  Long revision;

  protected Account() {}

  Account(String id, String loginId, String name, String hash, String role) {
    this.id = id;
    this.loginId = loginId;
    this.name = name;
    this.passwordHash = hash;
    this.role = role;
    this.active = true;
    this.createdAt = java.time.Instant.now().toString();
  }
}
