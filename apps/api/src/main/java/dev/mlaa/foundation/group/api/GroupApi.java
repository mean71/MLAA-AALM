package dev.mlaa.foundation.group.api;

import java.util.UUID;

/** 가입 흐름이 같은 트랜잭션에서 호출하는 조직 생성과 첫 정책 판. */
public interface GroupApi {
  UUID createForSignup(UUID organizationId, String name, UUID ownerId, byte[] addressHash);

  void initializePolicyForSignup(UUID organizationId);
}
