package com.gozip.backend.auth;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

interface AccountRepository extends JpaRepository<Account, String> {
  Optional<Account> findByLoginId(String loginId);

  List<Account> findAllByOrderByCreatedAt();

  long countByRoleAndActive(String role, boolean active);
}
