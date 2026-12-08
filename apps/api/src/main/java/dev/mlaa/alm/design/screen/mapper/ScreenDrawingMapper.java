package dev.mlaa.alm.design.screen.mapper;

import dev.mlaa.alm.design.screen.domain.ScreenRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 화면 그림 자료 — 화면과 그 부모 · 탭 화면, 화면마다의 화면 설계서를 찾는다(휴지통 · 지운 기록은 빠진다) */
@Mapper
public interface ScreenDrawingMapper {

  /** 프로젝트의 화면 하나(없거나 휴지통이면 null) */
  @Nullable ScreenRow screen(@Param("projectId") UUID projectId, @Param("screenId") UUID screenId);

  /** 그 화면을 부모로 둔 탭 화면들 — 화면 순서 · 번호 차례 */
  List<ScreenRow> tabs(@Param("projectId") UUID projectId, @Param("parentId") UUID parentId);
}
