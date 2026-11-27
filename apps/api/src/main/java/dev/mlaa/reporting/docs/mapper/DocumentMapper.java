package dev.mlaa.reporting.docs.mapper;

import dev.mlaa.reporting.docs.domain.AreaLine;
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

  /** 프로젝트의 기능 영역(번호 순) */
  List<AreaLine> areas(@Param("projectId") UUID projectId);

  /** 프로젝트의 요구(번호 순) — 휴지통 · 보관된 것은 뺀다 */
  List<RequirementLine> requirements(@Param("projectId") UUID projectId);
}
