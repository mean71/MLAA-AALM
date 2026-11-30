package dev.mlaa.foundation.records.mapper;

import dev.mlaa.foundation.records.domain.RequestLogRow;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 요청 기록 — 주체 × 요청 ID의 처음 결과 요지. 넣기 · 읽기만 */
@Mapper
public interface RequestLedgerMapper {

  /** 같은 주체 · 요청 ID의 트랜잭션 잠금 — 다른 트랜잭션이 쥐고 있으면 기다리지 않고 거짓 */
  boolean tryLock(@Param("subject") UUID subject, @Param("key") String key);

  @Nullable RequestLogRow find(@Param("subject") UUID subject, @Param("key") String key);

  void insert(
      @Param("subject") UUID subject,
      @Param("key") String key,
      @Param("organizationId") UUID organizationId,
      @Param("operationId") String operationId,
      @Param("digest") byte[] digest,
      @Param("status") int status,
      @Param("result") String result);
}
