package dev.mlaa.alm.design.architecture.mapper;

import dev.mlaa.alm.design.architecture.domain.ArchitectureEdgeRow;
import dev.mlaa.alm.design.architecture.domain.ArchitectureLinkRow;
import dev.mlaa.alm.design.architecture.domain.ArchitectureRecordRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 아키텍처 기록의 지금 판과 그 기록에 이어진 다른 종류 기록 — 휴지통 · 영구 삭제된 기록은 빠진다 */
@Mapper
public interface ArchitectureMapper {

  /** 이 조직에 그 프로젝트가 있는가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  /** 그 종류의 기록 전부(번호 순) */
  List<ArchitectureRecordRow> records(
      @Param("projectId") UUID projectId, @Param("kind") String kind);

  /** 아키텍처 기록(요소 · 관계 · 시나리오 · 제약)과 결정 · 요구 · 위험 · 기술 부채 사이의 끊기지 않은 링크 */
  List<ArchitectureLinkRow> links(@Param("projectId") UUID projectId);

  /** 아키텍처 요소에 닿는 끊기지 않은 링크 — 상대는 아키텍처 요소이거나 결정(두 끝 모두 휴지통 밖) */
  List<ArchitectureEdgeRow> edges(@Param("projectId") UUID projectId);
}
