package dev.mlaa.foundation.project.mapper;

import dev.mlaa.foundation.project.domain.ProjectMemberRow;
import dev.mlaa.foundation.project.domain.ProjectRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 프로젝트 */
@Mapper
public interface ProjectMapper {

  boolean nameTaken(@Param("name") String name);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("name") String name,
      @Param("creatorId") UUID creatorId,
      @Param("type") @Nullable String type);

  /** 만든 사람에게 붙일 제품 기본 역할(프로젝트 범위에서 프로젝트를 관리하는 역할)의 ID와 버전 — "id:ver" */
  @Nullable String creatorRole();

  void grantCreator(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("roleId") UUID roleId,
      @Param("roleVersion") int roleVersion,
      @Param("projectId") UUID projectId);

  /** 기록 종류 규칙 한 줄과 번호 발급 줄 */
  void insertKindRule(
      @Param("projectId") UUID projectId,
      @Param("organizationId") UUID organizationId,
      @Param("kind") String kind,
      @Param("prefix") String prefix,
      @Param("action") String action);

  void insertCounter(
      @Param("projectId") UUID projectId,
      @Param("organizationId") UUID organizationId,
      @Param("kind") String kind);

  /** 이 계정이 내용을 볼 수 있는 프로젝트 */
  List<ProjectRow> visible(@Param("accountId") UUID accountId);

  List<ProjectMemberRow> members(@Param("projectId") UUID projectId);
}
