package dev.mlaa.foundation.approval.mapper;

import dev.mlaa.foundation.approval.domain.ApprovalRequestRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 결재 요청 — 추가만. 상태(열림 · 닫힘 · 낡음)는 읽을 때 계산한다 */
@Mapper
public interface RecordApprovalRequestMapper {

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("projectId") UUID projectId,
      @Param("targetId") UUID targetId,
      @Param("targetVersion") int targetVersion,
      @Param("requesterId") UUID requesterId);

  @Nullable ApprovalRequestRow find(@Param("id") UUID id);

  /** 프로젝트의 열린 요청 가운데 처리할 수 있는 것(대상이 휴지통 · 영구 삭제 아님, 프로젝트 보관 아님, 승인 대상 종류) — 새 것부터 */
  List<ApprovalRequestRow> open(
      @Param("projectId") UUID projectId, @Param("limit") int limit, @Param("offset") long offset);

  int countOpen(@Param("projectId") UUID projectId);

  /** 기록 하나의 지금 버전에 걸린 열린 요청 — 처리할 수 없는 기록(휴지통 · 영구 삭제 · 프로젝트 보관 · 승인 대상 아닌 종류)이면 빔. 먼저 올린 것부터 */
  List<ApprovalRequestRow> openOnRecord(@Param("targetId") UUID targetId);

  /** 같은 사람이 같은 대상 · 버전에 이미 올린 요청이 있는가 */
  boolean requestedBy(
      @Param("targetId") UUID targetId,
      @Param("targetVersion") int targetVersion,
      @Param("requesterId") UUID requesterId);

  /** 이 조직에 있는 프로젝트인가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  /** 보관된 프로젝트인가 */
  boolean projectArchived(@Param("projectId") UUID projectId);
}
