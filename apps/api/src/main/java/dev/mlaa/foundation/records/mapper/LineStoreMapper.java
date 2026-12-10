package dev.mlaa.foundation.records.mapper;

import dev.mlaa.foundation.records.domain.LineCount;
import dev.mlaa.foundation.records.domain.LineRead;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.StoredLine;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 종류마다 따로 둔 줄 표 — 표 이름과 칸 이름은 종류 정의(등록 때 이름 꼴을 검사함)에서만 온다. 모든 줄 표는 rec_id · ver · org_id와 줄 ID를 담는
 * 칸(idColumn — 보통 no, 차례가 곧 줄 ID인 표는 그 차례 칸)을 갖는다.
 */
@Mapper
public interface LineStoreMapper {

  /** 줄들을 한 문장으로 넣는다 */
  void insert(
      @Param("table") String table,
      @Param("idColumn") String idColumn,
      @Param("organizationId") UUID organizationId,
      @Param("columns") List<String> columns,
      @Param("lines") List<StoredLine> lines);

  /** 한 기록 버전의 줄 — 차례 칸(표의 칸 이름) 뒤 줄 ID 순 */
  List<LineRead> lines(
      @Param("table") String table,
      @Param("idColumn") String idColumn,
      @Param("order") List<String> order,
      @Param("id") UUID id,
      @Param("version") int version);

  /** 여러 기록 버전의 줄 — 기록 · 버전 · 차례 칸 · 줄 ID 순 */
  List<LineRead> linesOf(
      @Param("table") String table,
      @Param("idColumn") String idColumn,
      @Param("order") List<String> order,
      @Param("keys") List<RecordVersionKey> keys);

  /** 이 기록의 어느 버전에든 있었던 줄 ID */
  List<Integer> lineIdsEver(
      @Param("table") String table, @Param("idColumn") String idColumn, @Param("id") UUID id);

  /** 이 기록의 어느 버전에든 그 칸에 있었던 값(빈 값은 빠진다) */
  List<String> valuesEver(
      @Param("table") String table, @Param("column") String column, @Param("id") UUID id);

  /** 기록 버전마다 줄 수 — 줄이 없는 버전은 빠진다 */
  List<LineCount> counts(@Param("table") String table, @Param("keys") List<RecordVersionKey> keys);
}
