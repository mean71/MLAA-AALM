package dev.mlaa.alm.design.data.mapper;

import dev.mlaa.alm.design.data.domain.ColumnReferrer;
import dev.mlaa.alm.design.data.domain.DesignQuery;
import dev.mlaa.alm.design.data.domain.DesignRow;
import dev.mlaa.alm.design.data.domain.GapCount;
import dev.mlaa.alm.design.data.domain.RecordHead;
import dev.mlaa.alm.design.data.domain.ReferencePair;
import dev.mlaa.alm.design.data.domain.StoredPair;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 데이터 설계 조회 — 기록의 지금 버전을 종류 칸으로 거르고, 수(컬럼 · 이어진 요구 · 빠진 것)는 조회 때 센다 */
@Mapper
public interface DataDesignMapper {

  /** 이 조직에 그 프로젝트가 있는가 */
  boolean projectExists(@Param("projectId") UUID projectId);

  /** 기록 하나의 프로젝트와 종류(휴지통 · 이 조직 밖이면 null) */
  @Nullable RecordHead head(@Param("id") UUID id);

  List<DesignRow> tables(
      @Param("projectId") UUID projectId,
      @Param("query") DesignQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countTables(@Param("projectId") UUID projectId, @Param("query") DesignQuery query);

  /** 테이블의 빠진 것 — 물리 이름 미정 · 관련 요구 없는 테이블 · 개인정보인데 암호화하지 않은 컬럼 */
  List<GapCount> tableGaps(@Param("projectId") UUID projectId);

  /** 테이블 하나 */
  @Nullable DesignRow table(@Param("projectId") UUID projectId, @Param("id") UUID id);

  /** 테이블들의 컬럼(테이블마다 컬럼 순서) — 테이블을 주지 않으면 프로젝트 전부 */
  List<DesignRow> columns(
      @Param("projectId") UUID projectId, @Param("tableIds") @Nullable List<UUID> tableIds);

  /** ERD의 컬럼 — 컬럼마다 키 역할, 키만이면 기본 키 ∪ 외래 키(기본 키 먼저) */
  List<DesignRow> erdColumns(
      @Param("projectId") UUID projectId,
      @Param("tableIds") @Nullable List<UUID> tableIds,
      @Param("onlyKeys") boolean onlyKeys);

  /** 관계들의 지금 버전에 적힌 컬럼 짝(관계마다 차례대로) */
  List<StoredPair> storedPairs(@Param("relationIds") List<UUID> relationIds);

  /** 테이블들의 컬럼 가운데 참조 컬럼이 있는 것 — 자식 컬럼 · 참조 컬럼과 두 테이블(자식 테이블 · 컬럼 순서) */
  List<ReferencePair> referencePairs(
      @Param("projectId") UUID projectId, @Param("tableIds") List<UUID> tableIds);

  /** 테이블들이 부모나 자식인 관계 — 테이블을 주지 않으면 프로젝트 전부 */
  List<DesignRow> relations(
      @Param("projectId") UUID projectId, @Param("tableIds") @Nullable List<UUID> tableIds);

  /** ERD의 테이블 — 주제 영역을 고르면 그 영역과, 그 영역과 관계로 이어진 이웃 테이블 */
  List<DesignRow> erdTables(
      @Param("projectId") UUID projectId, @Param("subject") @Nullable String subject);

  /** 컬럼들을 가리키는 살아 있는 추적 링크 */
  List<ColumnReferrer> referrers(@Param("columnIds") List<UUID> columnIds);

  List<DesignRow> rules(
      @Param("projectId") UUID projectId,
      @Param("query") DesignQuery query,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int countRules(@Param("projectId") UUID projectId, @Param("query") DesignQuery query);

  /** 무결성 규칙의 빠진 것 — 강제 위치 없음 · DB 밖에서만 지킴 */
  List<GapCount> ruleGaps(@Param("projectId") UUID projectId);

  /** 그 테이블의 색인(컬럼 줄 포함) */
  List<DesignRow> indexes(@Param("projectId") UUID projectId, @Param("tableId") UUID tableId);

  /** 그 테이블의 제약(컬럼 줄 포함) — 기본 키 · 유일 키 · CHECK 순 */
  List<DesignRow> constraints(@Param("projectId") UUID projectId, @Param("tableId") UUID tableId);

  /** 그 테이블의 살아 있는 컬럼 ID */
  List<UUID> columnIdsOfTable(@Param("projectId") UUID projectId, @Param("tableId") UUID tableId);

  /** 같은 테이블의 다른 제약 가운데 그 종류나 이름이 겹치는 것의 번호(없으면 null) */
  @Nullable String conflictingConstraint(
      @Param("projectId") UUID projectId,
      @Param("tableId") UUID tableId,
      @Param("self") @Nullable UUID self,
      @Param("kind") @Nullable String kind,
      @Param("pname") @Nullable String pname);
}
