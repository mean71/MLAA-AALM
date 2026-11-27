package dev.mlaa.foundation.account.mapper;

import java.time.OffsetDateTime;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 가입 문 — 운영 제어의 지금 값과 조직 밖 사건의 수(수만 돌려주는 DB 함수) */
@Mapper
public interface SignupGateMapper {

  /** 운영 제어 하나의 지금 값. 줄이 없으면 null */
  @Nullable String currentValue(@Param("control") String control);

  /** 그때부터 지금까지 그 종류의 조직 밖 사건 수 */
  long outsideEventCount(@Param("kind") String kind, @Param("since") OffsetDateTime since);
}
