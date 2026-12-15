package dev.mlaa.foundation.approval.mapper;

import dev.mlaa.foundation.approval.domain.ApprovalRow;
import dev.mlaa.foundation.approval.domain.ApprovalTarget;
import dev.mlaa.foundation.approval.domain.ChallengeRow;
import dev.mlaa.foundation.approval.domain.ChangeRequestTarget;
import dev.mlaa.foundation.approval.domain.ConsumableApproval;
import dev.mlaa.global.common.ListConditions;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 승인 도전값과 승인 기록 */
@Mapper
public interface ApprovalMapper {

  /** 줄 수 있는 역할의 종류 — 보관했거나 보이지 않으면 null */
  @Nullable String roleClass(@Param("roleId") UUID roleId);

  /** 할당의 역할 종류 — 보이지 않으면 null */
  @Nullable String grantRoleClass(@Param("grantId") @Nullable UUID grantId);

  @Nullable ApprovalTarget target(@Param("recordId") UUID recordId);

  @Nullable ChangeRequestTarget changeRequest(@Param("id") UUID id);

  void insertChallenge(
      @Param("challenge") byte[] challenge,
      @Param("organizationId") UUID organizationId,
      @Param("targetKind") String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("targetVersion") int targetVersion,
      @Param("requesterId") UUID requesterId,
      @Param("projectId") UUID projectId,
      @Param("digest") byte @Nullable [] digest,
      @Param("requestId") @Nullable UUID requestId);

  /** 도전값 한 줄을 잠그고 읽는다 */
  @Nullable ChallengeRow challengeForUpdate(@Param("challenge") byte[] challenge);

  void markChallengeUsed(@Param("challenge") byte[] challenge);

  /** 이 계정의 끊지 않은 할당 가운데 그 프로젝트에서 그 행위를 허용하는 것 하나 */
  @Nullable UUID basisGrant(
      @Param("accountId") UUID accountId,
      @Param("actionId") String actionId,
      @Param("projectId") UUID projectId);

  void insertApproval(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("challenge") byte[] challenge,
      @Param("linkId") UUID linkId,
      @Param("screenVersion") int screenVersion,
      @Param("self") boolean self,
      @Param("actionId") String actionId,
      @Param("basisGrantId") @Nullable UUID basisGrantId,
      @Param("reason") @Nullable String reason);

  /** 그 버전에 승인을 적는다(한 번만 — 이미 적혀 있으면 0) */
  int markApproved(
      @Param("recordId") UUID recordId,
      @Param("version") int version,
      @Param("approvalId") UUID approvalId);

  @Nullable ConsumableApproval consumable(@Param("id") UUID id);

  int consume(
      @Param("id") UUID id,
      @Param("orgId") UUID orgId,
      @Param("action") String action,
      @Param("requestKey") String requestKey,
      @Param("targetId") @Nullable UUID targetId,
      @Param("version") int version);

  /** 그 대상의 승인 한 쪽 — 찾기 글자로 좁히고 정한 차례로 놓는다 */
  List<ApprovalRow> approvals(
      @Param("recordId") UUID recordId, @Param("conditions") ListConditions conditions);

  /** 같은 조건의 전체 수 */
  int countApprovals(
      @Param("recordId") UUID recordId, @Param("conditions") ListConditions conditions);

  /** 조직 정책의 지금 판 「요청자 = 승인자 허용」(정책 판이 없으면 거짓 — 모르면 막는다) */
  boolean selfApprovalAllowed(@Param("organizationId") UUID organizationId);

  /** 마지막 승인본 다음 판부터 지금 판까지를 쓴 계정 가운데 이 계정이 있는가 — 자기 승인 판정의 범위 */
  boolean authoredSinceApproved(
      @Param("recordId") UUID recordId, @Param("accountId") UUID accountId);
}
