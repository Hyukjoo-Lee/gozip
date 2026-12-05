package com.gozip.backend.store;

/** API 호환용 메모리 객체. payload는 업무 테이블에서 복원하며 DB에 저장하지 않습니다. */
class StoredDocument {

  String documentKey;

  String collection;

  String documentId;

  String projectId;

  String updatedAt;

  String payload;

  Long revision;

  protected StoredDocument() {}

  StoredDocument(String collection, String id) {
    this.documentKey = key(collection, id);
    this.collection = collection;
    this.documentId = id;
  }

  static String key(String collection, String id) {
    return collection + ":" + id;
  }
}
