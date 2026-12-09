package dev.mlaa.foundation.records.mapper;

import dev.mlaa.foundation.records.domain.HeadRead;
import dev.mlaa.foundation.records.domain.RecordVersionKey;
import dev.mlaa.foundation.records.domain.StoredLine;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 종류마다 따로 둔 머리 표(버전마다 한 줄) — 표 이름과 칸 이름은 종류 정의(등록 때 이름 꼴을 검사함)에서만 온다. 모든 머리 표는 rec_id · ver ·
 * org_id를 갖는다.
 */
@Mapper
public interface HeadStoreMapper {

  /** 한 버전의 줄을 넣는다 — 값은 칸 대응의 차례 */
  void insert(
      @Param("table") String table,
      @Param("organizationId") UUID organizationId,
      @Param("id") UUID id,
      @Param("version") int version,
      @Param("values") List<StoredLine.Value> values);

  /** 여러 기록 버전의 줄 */
  List<HeadRead> rows(@Param("table") String table, @Param("keys") List<RecordVersionKey> keys);
}
