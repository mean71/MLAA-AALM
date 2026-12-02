package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.AccountName;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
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

  /** 보내기 제한 셈의 한 창 — 가입 처리 · 인증번호 보내기가 올린 수 그대로(없으면 0) */
  long windowHits(
      @Param("bucket") String bucket,
      @Param("keyHash") byte[] keyHash,
      @Param("windowStart") OffsetDateTime windowStart);

  /** 이 조직의 계정과 지금 이어진 구성원 이름 */
  List<AccountName> accountNames(@Param("accountIds") Collection<UUID> accountIds);
}
