package com.gozip.backend.store;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface DocumentRepository extends JpaRepository<StoredDocument, String> {
  List<StoredDocument> findByCollectionOrderByDocumentId(String collection);

  List<StoredDocument> findByProjectIdAndCollectionIn(
    String projectId,
    Collection<String> collections
  );

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select d from StoredDocument d where d.documentKey = :key")
  Optional<StoredDocument> lockByKey(@Param("key") String key);
}
