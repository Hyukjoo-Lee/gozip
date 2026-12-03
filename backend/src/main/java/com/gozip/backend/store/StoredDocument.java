package com.gozip.backend.store;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

@Entity
@Table(
  name = "erp_documents",
  indexes = {
    @Index(name = "idx_documents_collection", columnList = "collection_name"),
    @Index(name = "idx_documents_project", columnList = "project_id"),
  }
)
class StoredDocument {

  @Id
  @Column(length = 170)
  String documentKey;

  @Column(name = "collection_name", nullable = false, length = 30)
  String collection;

  @Column(nullable = false, length = 128)
  String documentId;

  @Column(name = "project_id", length = 128)
  String projectId;

  @Column(nullable = false, length = 40)
  String updatedAt;

  @Lob
  @Column(nullable = false)
  String payload;

  @Version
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
