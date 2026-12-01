package dev.mlaa.foundation.group.api;

import java.util.UUID;

/** 같은 트랜잭션에서 호출하는 조직 생성과 첫 정책 판 — 가입(고객 조직)과 설치 명령(운영 조직). */
public interface GroupApi {

  /** 운영 조직의 ID — 제품 고정 값. 운영 조직은 이 ID로 하나만 있다(DB 검사 · 유일 색인) */
  UUID OPERATOR_ORGANIZATION_ID = UUID.fromString("00000000-0000-7000-8000-0000000000f0");

  UUID createForSignup(UUID organizationId, String name, UUID ownerId, byte[] addressHash);

  /** 운영 조직을 고정 ID로 만든다 — 설치 명령만 부른다. 이미 있으면 DB가 거부한다 */
  UUID createOperator(String name, UUID ownerId);

  void initializePolicyForSignup(UUID organizationId);
}
