package dev.mlaa.foundation.audit.mapper;

import dev.mlaa.foundation.audit.domain.AuditRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 감사 기록 — 넣기만 한다 */
@Mapper
public interface AuditLogMapper {

  void unknownLoginDenied(@Param("id") UUID id);

  void signupLimitReached(@Param("id") UUID id);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") @Nullable UUID accountId,
      @Param("actionId") String actionId,
      @Param("targetId") @Nullable UUID targetId,
      @Param("decision") String decision,
      @Param("reason") @Nullable String reason);

  /** 그 대상이 기록이면 그 기록의 프로젝트(기록이 아니면 없음) */
  @Nullable UUID recordProject(@Param("targetId") UUID targetId);

  List<UUID> projects();

  /** 감사 기록 — 내용 보기 범위 안에서 새것부터 읽는다. */
  List<AuditRow> list(
      @Param("targetKind") @Nullable String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("projects") List<UUID> projects,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int count(
      @Param("targetKind") @Nullable String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("projects") List<UUID> projects);
}
