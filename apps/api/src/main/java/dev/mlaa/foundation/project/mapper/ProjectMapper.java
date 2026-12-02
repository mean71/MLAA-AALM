package dev.mlaa.foundation.project.mapper;

import dev.mlaa.foundation.project.domain.ProjectMemberRow;
import dev.mlaa.foundation.project.domain.ProjectRow;
import dev.mlaa.global.common.ListConditions;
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

  /** 그 계정이 내용을 볼 수 있는 프로젝트 한 쪽 — 찾기 글자로 좁히고 정한 차례로 놓는다 */
  List<ProjectRow> visiblePage(
      @Param("accountId") UUID accountId, @Param("conditions") ListConditions conditions);

  /** 같은 조건의 전체 수 */
  int countVisible(
      @Param("accountId") UUID accountId, @Param("conditions") ListConditions conditions);

  List<ProjectMemberRow> members(@Param("projectId") UUID projectId);

  /** 공통 기능 영역을 고정한다 — 바뀐 줄 수 */
  int setCommonArea(@Param("projectId") UUID projectId, @Param("areaId") UUID areaId);

  /** 프로젝트 줄을 잠근다 — 외래 키 검사(FOR KEY SHARE)는 막지 않는다 */
  @Nullable Integer lockForStructure(@Param("projectId") UUID projectId);
}
