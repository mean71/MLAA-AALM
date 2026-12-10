package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 권한 판정의 자리 — 「이 계정이 이 범위에서 이 행위를 할 수 있나」. 권한 모듈이 채운다.
 *
 * <p>쓰기와 조회의 첫 줄에서 부른다. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다. 원천은 내 유효 권한과 같다 — 계정의 유효 행위(끊지 않은 역할 할당 → 역할
 * 버전의 허용 행위, 그리고 계정에 직접 켠 행위).
 */
public interface AuthorizationPort {

  /** 할 수 없으면 403(권한 없음)으로 실패하고 감사에 거부 한 줄을 남긴다. projectId가 없으면 조직 범위 */
  void require(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /** 대상이 알려진 호출은 거부 감사에도 그 ID를 남긴다. */
  default void require(
      CurrentAccount current, String actionId, @Nullable UUID projectId, @Nullable UUID targetId) {
    require(current, actionId, projectId);
  }

  /**
   * 감사 부작용 없는 판정과 그 근거 — 공통 쓰기 틀이 쓴다. 거부 감사는 부르는 쪽이 한 곳에서 남긴다.
   *
   * <p>{@link #require}와 한 경로에서 섞어 쓰지 않는다(거부 감사가 두 번 남는다).
   */
  Judgement judge(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /**
   * 판정 결과.
   *
   * @param allowed 허용인가
   * @param grant 허용한 할당과 그 역할의 버전 — 거부면 없음
   * @param sourceVersion 판정 때 조직의 권한 판
   */
  record Judgement(boolean allowed, @Nullable GrantBasis grant, @Nullable Integer sourceVersion) {

    /** 감사 근거 요약 — 고정 키와 ID · 판만 */
    public @Nullable String basis() {
      if (grant == null) {
        return null;
      }
      return grant.direct() ? "직접허용=" + grant.id() : "할당=" + grant.id() + ";역할판=" + grant.version();
    }
  }

  /** 판정만 한다(감사에 남기지 않는다) */
  boolean allowed(CurrentAccount current, String actionId, @Nullable UUID projectId);

  /**
   * 다른 계정이 그 행위를 할 수 있는가 — 판정만 한다(감사에 남기지 않는다). 화면에 「이 사람은 고칠 수 없음」을 보이는 계산에 쓴다. 채우지 않은 구현은 할 수 없다고
   * 답한다.
   */
  default boolean allowedFor(UUID accountId, String actionId, UUID projectId) {
    return false;
  }

  /** 이 행위를 에이전트가 MCP로 부를 수 있는가 — 계정의 권한과 별개로 행위마다 정한 값이다. 채우지 않은 구현은 부를 수 없다고 답한다. */
  default boolean agentCallable(String actionId) {
    return false;
  }

  /** 다른 계정이 지금도 그 행위를 할 수 있는지 확인한다. 거부 감사의 주체는 실행을 요청한 계정이다. */
  void requireForAccount(
      CurrentAccount current,
      UUID accountId,
      String actionId,
      UUID projectId,
      String attemptedAction);

  /**
   * 판정의 근거 한 줄.
   *
   * @param id 역할 할당, 또는 계정에 직접 켠 행위(직접 허용)의 ID
   * @param version 판정에 쓴 그 역할의 지금 버전 — 직접 허용이면 0
   * @param direct 직접 허용에서 왔는가. 위임 · 회수 · 승인의 근거는 늘 역할 할당이다(직접 허용은 근거가 되지 못한다)
   */
  record GrantBasis(UUID id, int version, boolean direct) {

    /** 역할 할당의 근거와 판정에 쓴 그 역할의 지금 버전 */
    public GrantBasis(UUID id, int version) {
      this(id, version, false);
    }
  }

  /** 새 역할 전체를 혼자 덮는 근거. 없으면 null. projectId 없는 프로젝트 범위는 목록 미리 보기다. */
  @Nullable GrantBasis delegationBasis(
      CurrentAccount current, UUID roleId, String scopeKind, @Nullable UUID projectId);
}
