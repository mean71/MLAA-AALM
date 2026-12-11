package dev.mlaa.alm.design.detailed.mapper;

import dev.mlaa.alm.design.detailed.domain.AuthzActionRow;
import dev.mlaa.alm.design.detailed.domain.AuthzCellRow;
import dev.mlaa.alm.design.detailed.domain.AuthzHeadRow;
import dev.mlaa.alm.design.detailed.domain.AuthzRoleRow;
import dev.mlaa.alm.design.detailed.domain.DesignRefRow;
import dev.mlaa.alm.design.detailed.domain.StateMachineRow;
import dev.mlaa.alm.design.detailed.domain.SummaryRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 상세 설계 현황과 권한 매트릭스 — 휴지통 밖 기록의 지금 버전만 읽는다 */
@Mapper
public interface DetailedDesignMapper {

  /** 이 조직에 그 프로젝트가 있는가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  SummaryRow summary(@Param("projectId") UUID projectId);

  /** 상태 전이 기록마다 상태 · 전이 수와 살필 것(번호 차례) */
  List<StateMachineRow> stateMachines(@Param("projectId") UUID projectId);

  /** 권한 설계 기록(번호 차례) */
  List<DesignRefRow> authzDesigns(@Param("projectId") UUID projectId);

  /** 그 프로젝트의 권한 설계 기록 하나의 지금 버전 머리 — 없거나 휴지통이면 null */
  @Nullable AuthzHeadRow authzHead(@Param("projectId") UUID projectId, @Param("id") UUID id);

  List<AuthzRoleRow> authzRoles(@Param("id") UUID id, @Param("version") int version);

  List<AuthzActionRow> authzActions(@Param("id") UUID id, @Param("version") int version);

  List<AuthzCellRow> authzCells(@Param("id") UUID id, @Param("version") int version);

  /** 시퀀스의 참여자로 삼을 수 있는 요소인가 — 이 프로젝트의 사람 · 컨테이너 · 바깥 시스템 */
  boolean sequenceParticipantExists(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 이 프로젝트의 API 기록인가 */
  boolean apiExists(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 모듈 명세 한 장(JSON) — 그 프로젝트의 휴지통 밖 모듈이 아니면 없음 */
  @Nullable String moduleSpec(@Param("projectId") UUID projectId, @Param("moduleId") UUID moduleId);
}
