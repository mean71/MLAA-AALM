package dev.mlaa.admin.operator.mapper;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 고지 문서 게시의 조직 밖 사건 — 넣기만(앱 계정은 조직 밖 사건을 읽지 않는다) */
@Mapper
public interface LegalNoticeEventMapper {

  /** 사건 「고지 문서 게시」 한 줄 — 사유 = 바뀐 요지, 근거 = 문서 · 버전 · 승인 */
  void insert(
      @Param("id") UUID id,
      @Param("operatorId") UUID operatorId,
      @Param("reason") String reason,
      @Param("at") OffsetDateTime at,
      @Param("basis") String basis);
}
