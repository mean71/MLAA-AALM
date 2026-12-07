package dev.mlaa.alm.design.interfaces.mapper;

import dev.mlaa.alm.design.interfaces.domain.InterfaceQuery;
import dev.mlaa.alm.design.interfaces.domain.RecordPlace;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 인터페이스 설계 조회 — 지금 판의 API · API 칸 · 오류 코드 · 조회 정의를 한 번에 모아 줄마다 JSON으로 낸다(저장하지 않는 값은 조회 때 계산) */
@Mapper
public interface InterfaceMapper {

  /** 이 조직에 그 프로젝트가 있는가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  /** 기록이 놓인 곳(휴지통 · 영구 삭제면 없음) */
  @Nullable RecordPlace place(@Param("recordId") UUID recordId);

  String summary(@Param("projectId") UUID projectId);

  List<String> operations(
      @Param("projectId") UUID projectId,
      @Param("query") InterfaceQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countOperations(@Param("projectId") UUID projectId, @Param("query") InterfaceQuery query);

  List<String> queries(
      @Param("projectId") UUID projectId,
      @Param("query") InterfaceQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countQueries(@Param("projectId") UUID projectId, @Param("query") InterfaceQuery query);

  List<String> errorCodes(
      @Param("projectId") UUID projectId, @Param("limit") int limit, @Param("offset") long offset);

  int countErrorCodes(@Param("projectId") UUID projectId);

  String detail(@Param("recordId") UUID recordId, @Param("projectId") UUID projectId);

  /** 이어진 기록 — 위쪽(요구 · 결정 · 조회 정의 · 요구사항 문서) 또는 아래쪽(그 밖, API 칸 빼고), 양쪽 방향 */
  List<String> links(
      @Param("recordId") UUID recordId,
      @Param("projectId") UUID projectId,
      @Param("up") boolean up,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countLinks(
      @Param("recordId") UUID recordId,
      @Param("projectId") UUID projectId,
      @Param("up") boolean up);
}
