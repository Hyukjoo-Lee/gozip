package com.gozip.backend.store;

import com.gozip.backend.auth.CurrentAccount;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.node.ObjectNode;

// 기록 종류별로 누가 보고 고칠 수 있는지. 화면(frontend/src/actions의 deny(...))과 같은 기준입니다.
final class Access {

  // 금액(money) 권한이 없으면 아예 보내지 않는 기록 종류
  static final Set<String> MONEY_COLLECTIONS = Set.of(
    "estimates",
    "payments",
    "costs",
    "quotes"
  );

  // 금액 권한이 없으면 빼고 보내는 칸. 이 사람이 저장할 때는 서버에 있던 값을 그대로 둡니다.
  static final Map<String, List<String>> MONEY_FIELDS = Map.of(
    "projects",
    List.of("contract"),
    "schedules",
    List.of("wage"),
    "defects",
    List.of("charge", "cost")
  );

  private Access() {}

  static boolean canRead(CurrentAccount me, String collection) {
    return me.has("money") || !MONEY_COLLECTIONS.contains(collection);
  }

  // 저장·삭제에 필요한 권한
  static String writeNeed(String collection, String id, boolean delete) {
    return switch (collection) {
      case "projects" -> delete ? "del" : "sites";
      case "estimates", "payments", "costs", "quotes" -> "moneyEdit";
      case "schedules", "syncstate" -> "sched";
      case "defects" -> "defect";
      case "worklogs" -> "log";
      case "vendors" -> "vendors";
      // 사람별 역할은 계정 화면에서 바꿉니다. 예전 방식(settings/roles, members)도 관리자만.
      case "members" -> "users";
      case "settings" -> "roles".equals(id) ? "users" : "settings";
      default -> "settings";
    };
  }

  static ObjectNode hide(CurrentAccount me, String collection, ObjectNode row) {
    if (me.has("money")) return row;
    var fields = MONEY_FIELDS.get(collection);
    if (fields == null) return row;
    ObjectNode copy = row.deepCopy();
    fields.forEach(copy::remove);
    return copy;
  }

  // 금액을 못 보는 사람이 저장하면, 숨긴 칸은 서버에 있던 값으로 되돌립니다(새 기록이면 비웁니다).
  static void keepHidden(
    CurrentAccount me,
    String collection,
    ObjectNode row,
    ObjectNode previous
  ) {
    if (me.has("money")) return;
    var fields = MONEY_FIELDS.get(collection);
    if (fields == null) return;
    for (String f : fields) {
      row.remove(f);
      if (previous != null && previous.has(f)) row.set(f, previous.get(f));
    }
  }
}
