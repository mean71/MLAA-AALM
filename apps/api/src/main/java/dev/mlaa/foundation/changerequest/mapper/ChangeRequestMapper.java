package dev.mlaa.foundation.changerequest.mapper;

import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.ChangeRequestRow;
import dev.mlaa.global.common.ListConditions;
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
      @Param("reason") @Nullable String reason,
      @Param("origin") String origin,
      @Param("connectionId") @Nullable UUID connectionId);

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

  /** 프로젝트의 변경 요청 한 쪽 — 대상 종류 · 대상 기록 · 상태 · 찾기 글자로 좁히고 정한 차례로 놓는다 */
  List<ChangeRequestRow> list(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("status") @Nullable String status,
      @Param("accountId") @Nullable UUID accountId,
      @Param("applyKind") @Nullable String applyKind,
      @Param("conditions") ListConditions conditions);

  /** 같은 조건의 전체 수 */
  int count(
      @Param("projectId") UUID projectId,
      @Param("kind") @Nullable String kind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("status") @Nullable String status,
      @Param("accountId") @Nullable UUID accountId,
      @Param("applyKind") @Nullable String applyKind,
      @Param("conditions") ListConditions conditions);

  /** 그 변경 요청의 바뀌는 칸 전부(대상 · 칸 차례) */
  List<ChangeLine> lines(@Param("id") UUID id);

  void markApplied(
      @Param("id") UUID id,
      @Param("approvalId") UUID approvalId,
      @Param("applyKind") String applyKind);

  void markRejected(@Param("id") UUID id, @Param("reason") @Nullable String reason);
}
