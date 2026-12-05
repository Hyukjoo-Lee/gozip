package com.gozip.backend.store;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

// 기본 test도 전용 GOZIP_TEST 계정으로 실행하며 개발 데이터와 분리합니다.
@ActiveProfiles(value = "test", inheritProfiles = false)
class OracleStoreApiTests extends StoreApiTests {

  @DynamicPropertySource
  static void isolatedOracle(DynamicPropertyRegistry properties) {
    String url = System.getenv("GOZIP_TEST_DB_URL");
    String password = System.getenv("GOZIP_TEST_DB_PASSWORD");
    if (
      url == null ||
      !url.matches("jdbc:oracle:thin:@//127\\.0\\.0\\.1:[0-9]+/FREEPDB1") ||
      password == null ||
      password.isBlank()
    ) {
      throw new IllegalStateException(
        "node deploy/dev.mjs test-oracle로 로컬 테스트 전용 계정을 사용해 주세요."
      );
    }
    // 외부 SPRING_DATASOURCE_* / SPRING_FLYWAY_* 설정보다 우선하여 개발 데이터 접근을 막습니다.
    properties.add("spring.datasource.url", () -> url);
    properties.add("spring.datasource.username", () -> "GOZIP_TEST");
    properties.add("spring.datasource.password", () -> password);
    properties.add("spring.flyway.url", () -> url);
    properties.add("spring.flyway.user", () -> "GOZIP_TEST");
    properties.add("spring.flyway.password", () -> password);
  }

  @Autowired
  JdbcTemplate jdbc;

  @Test
  void usesIsolatedOracleSchemaClobAndFlyway() {
    assertThat(
      jdbc.queryForObject("SELECT USER FROM dual", String.class)
    ).isEqualTo("GOZIP_TEST");
    assertThat(
      jdbc.queryForObject(
        "SELECT data_type FROM user_tab_columns WHERE table_name = 'ERP_DOCUMENTS' AND column_name = 'PAYLOAD'",
        String.class
      )
    ).isEqualTo("CLOB");
    assertThat(
      jdbc.queryForObject(
        "SELECT COUNT(*) FROM \"flyway_schema_history\" WHERE \"success\" = 1",
        Integer.class
      )
    ).isEqualTo(3);
    assertThat(
      jdbc.queryForObject(
        "SELECT storage_state FROM ERP_STORAGE_STATE WHERE id=1",
        String.class
      )
    ).isEqualTo("ACTIVE");
  }
}
