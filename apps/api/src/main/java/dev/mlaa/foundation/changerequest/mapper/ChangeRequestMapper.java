package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.ChangeRequestRow;
import dev.mlaa.foundation.changerequest.domain.UsableApproval;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 변경 요청 — 요청 · 대상 · 바뀌는 칸 */
@Mapper
public interface ChangeRequestMapper {

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("projectId") UUID projectId,
      @Param("accountId") UUID accountId,
      @Param("reason") @Nullable String reason);

  void insertTarget(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("targetId") UUID targetId,
      @Param("seenVersion") int seenVersion);

  void insertField(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("targetId") UUID targetId,
      @Param("field") String field,
      @Param("newValue") String newValue);

  /** 한 줄을 잠그고 읽는다 */
  @Nullable ChangeRequestRow forUpdate(@Param("id") UUID id);

  @Nullable ChangeRequestRow find(@Param("id") UUID id);

  List<ChangeRequestRow> list(@Param("projectId") UUID projectId);

  /** 그 변경 요청의 바뀌는 칸 전부(대상 · 칸 차례) */
  List<ChangeLine> lines(@Param("id") UUID id);

  @Nullable UsableApproval approval(@Param("approvalId") UUID approvalId);

  void markApplied(
      @Param("id") UUID id,
      @Param("approvalId") UUID approvalId,
      @Param("applyKind") String applyKind);

  void insertApprovalUse(
      @Param("approvalId") UUID approvalId,
      @Param("organizationId") UUID organizationId,
      @Param("requestKey") String requestKey,
      @Param("targetId") UUID targetId);

  void markRejected(@Param("id") UUID id, @Param("reason") @Nullable String reason);
}
