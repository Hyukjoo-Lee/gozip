package com.gozip.backend.store;

// 기록 하나가 저장·삭제됐다는 알림. 내용은 담지 않습니다(받은 화면이 권한에 맞게 다시 읽음).
// projectId: 현장을 지울 때 화면이 딸린 기록도 함께 지우는 데 씁니다.
public record ChangeEvent(
  String collection,
  String id,
  String op,
  String updatedAt,
  String projectId,
  String by
) {}
