package dev.mlaa.alm.design.screen.mapper;

import dev.mlaa.alm.design.screen.domain.ScreenListRow;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 화면 목록 — 프로젝트의 화면(휴지통 · 지운 기록 빼고)을 조건으로 거르고 센다 */
@Mapper
public interface ScreenListMapper {

  List<ScreenListRow> screens(
      @Param("projectId") UUID projectId,
      @Param("search") @Nullable String search,
      @Param("pageKind") @Nullable String pageKind,
      @Param("state") @Nullable String state,
      @Param("noDesign") boolean noDesign,
      @Param("sort") String sort,
      @Param("size") int size,
      @Param("offset") int offset);

  int countScreens(
      @Param("projectId") UUID projectId,
      @Param("search") @Nullable String search,
      @Param("pageKind") @Nullable String pageKind,
      @Param("state") @Nullable String state,
      @Param("noDesign") boolean noDesign);
}
