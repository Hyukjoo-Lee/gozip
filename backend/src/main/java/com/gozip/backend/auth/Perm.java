package com.gozip.backend.auth;

import java.util.List;
import java.util.Map;
import java.util.Set;

// 역할별 권한. 프론트 frontend/src/lib/perm.js의 PERM과 똑같이 맞춥니다.
public final class Perm {

  public static final List<String> ROLES = List.of(
    "관리자",
    "실장",
    "현장",
    "보기"
  );

  private static final Map<String, Set<String>> PERM = Map.of(
    "관리자",
    Set.of(
      "money",
      "sites",
      "moneyEdit",
      "sched",
      "defect",
      "log",
      "vendors",
      "settings",
      "del",
      "users"
    ),
    "실장",
    Set.of("money", "sites", "moneyEdit", "sched", "defect", "log", "vendors"),
    "현장",
    Set.of("sched", "defect", "log"),
    "보기",
    Set.of("money")
  );

  private Perm() {}

  public static boolean has(String role, String key) {
    return PERM.getOrDefault(role, Set.of()).contains(key);
  }

  // 무언가를 입력할 수 있는 역할인지(사진 올리기 등).
  public static boolean canWriteAnything(String role) {
    return PERM.getOrDefault(role, Set.of())
      .stream()
      .anyMatch(k -> !k.equals("money"));
  }
}
