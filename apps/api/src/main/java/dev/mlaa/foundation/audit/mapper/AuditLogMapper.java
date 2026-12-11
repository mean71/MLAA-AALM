package dev.mlaa.foundation.audit.mapper;

import dev.mlaa.foundation.audit.domain.AuditRow;
import dev.mlaa.foundation.audit.domain.GrantRoleName;
import dev.mlaa.global.common.ListConditions;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 감사 기록 — 넣기만 한다 */
@Mapper
public interface AuditLogMapper {

  /** 역할 할당들이 가리키는 역할의 버전별 이름 */
  List<GrantRoleName> grantRoleNames(@Param("grantIds") Collection<UUID> grantIds);

  void unknownLoginDenied(@Param("id") UUID id);

  void signupLimitReached(@Param("id") UUID id);

  void signupCodeLimitReached(@Param("id") UUID id);

  void installEvent(
      @Param("id") UUID id,
      @Param("kind") String kind,
      @Param("target") UUID target,
      @Param("activationCodeId") @Nullable UUID activationCodeId,
      @Param("basis") String basis);

  /** 감사 한 줄. 판정 원천 판이 없으면 쓰는 때의 조직 권한 판을 넣는다. */
  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") @Nullable UUID accountId,
      @Param("connectionId") @Nullable UUID connectionId,
      @Param("origin") String origin,
      @Param("actionId") String actionId,
      @Param("targetKind") @Nullable String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("fromVersion") @Nullable Integer fromVersion,
      @Param("toVersion") @Nullable Integer toVersion,
      @Param("basis") @Nullable String basis,
      @Param("sourceVersion") @Nullable Integer sourceVersion,
      @Param("decision") String decision,
      @Param("reason") @Nullable String reason);

  /** 그 대상이 기록이면 그 기록의 프로젝트(기록이 아니면 없음) */
  @Nullable UUID recordProject(@Param("targetId") UUID targetId);

  List<UUID> projects();

  /** 감사 기록 — 내용 보기 범위 안에서 새것부터 읽는다. 프로젝트로 좁히면 그 프로젝트와 그 안 대상(기록 · 변경 요청 · 역할 할당 · 추적 링크)의 것만 */
  List<AuditRow> list(
      @Param("targetKind") @Nullable String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("decision") @Nullable String decision,
      @Param("relatedAccountId") @Nullable UUID relatedAccountId,
      @Param("projectId") @Nullable UUID projectId,
      @Param("projects") List<UUID> projects,
      @Param("conditions") ListConditions conditions);

  int count(
      @Param("targetKind") @Nullable String targetKind,
      @Param("targetId") @Nullable UUID targetId,
      @Param("decision") @Nullable String decision,
      @Param("relatedAccountId") @Nullable UUID relatedAccountId,
      @Param("projectId") @Nullable UUID projectId,
      @Param("projects") List<UUID> projects,
      @Param("conditions") ListConditions conditions);
}
