package dev.mlaa.agent.gateway;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.PrincipalKind;
import java.util.Objects;
import java.util.UUID;

/**
 * 호출한 프로젝트 연결 — 한 연결은 프로젝트 하나에 고정된다.
 *
 * @param account 책임 계정과 그 구성원으로 일하는 에이전트(프로젝트 연결 종류여야 한다)
 * @param projectId 연결이 고정된 프로젝트 — 호출이 무엇을 달라 해도 이 프로젝트 밖은 보이지 않는다
 * @param writeAllowed 연결이 쓰기를 허용하는가(읽기 전용 연결이면 거짓)
 */
public record AgentConnection(CurrentAccount account, UUID projectId, boolean writeAllowed) {

  public AgentConnection {
    if (account.principalKind() != PrincipalKind.PROJECT_CONNECTION) {
      throw new IllegalArgumentException("프로젝트 연결이 아닌 계정은 에이전트 관문을 지나지 않는다");
    }
  }

  /** 연결 ID */
  public UUID connectionId() {
    return Objects.requireNonNull(account.connectionId());
  }

  /** 조직 ID */
  public UUID organizationId() {
    return account.organizationId();
  }
}
