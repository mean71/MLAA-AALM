package dev.mlaa.reporting.docs.mapper;

import dev.mlaa.reporting.docs.domain.AreaLine;
import dev.mlaa.reporting.docs.domain.RecordLine;
import dev.mlaa.reporting.docs.domain.RequirementLine;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 문서 보기 — 지금 기록을 읽기만 한다(저장하는 것이 없다) */
@Mapper
public interface DocumentMapper {

  @Nullable String projectName(@Param("projectId") UUID projectId);

  /** 프로젝트의 묶음 기록(그 종류 · 번호 순) — 저장 상태는 그 칸의 값 */
  List<AreaLine> groups(
      @Param("projectId") UUID projectId,
      @Param("kind") String kind,
      @Param("statusField") @Nullable String statusField);

  /** 프로젝트의 그 종류 기록(지금 판 · 번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<RecordLine> records(@Param("projectId") UUID projectId, @Param("kind") String kind);

  /** 프로젝트의 요구(번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<RequirementLine> requirements(@Param("projectId") UUID projectId);
}
