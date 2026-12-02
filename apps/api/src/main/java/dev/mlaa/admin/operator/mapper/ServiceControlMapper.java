package dev.mlaa.admin.operator.mapper;

import dev.mlaa.admin.operator.domain.ServiceControlChange;
import dev.mlaa.admin.operator.domain.ServiceControlEvent;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/**
 * 운영 제어 — 앱 DB 계정은 지금 값을 직접 고치지 않고 조직 밖 사건을 직접 읽지 않는다. 두 DB 함수로만 닿는다(함수가 서비스 관리자 계정 · 서비스 범위 할당을 다시
 * 확인한다).
 */
@Mapper
public interface ServiceControlMapper {

  /** 바꾸기 — 사건 한 줄과 지금 값(열림이면 공개 승인 기록까지)을 한 처리로 */
  ServiceControlChange change(
      @Param("operatorId") UUID operatorId,
      @Param("control") String control,
      @Param("base") String base,
      @Param("value") String value,
      @Param("reason") String reason,
      @Param("approvalId") @Nullable UUID approvalId,
      @Param("deployVersion") @Nullable String deployVersion,
      @Param("gates") @Nullable String gates);

  /** 운영 제어 바꿈 최근 limit 줄 + 공개 승인 · 공개 승인 철회의 마지막 한 줄씩 */
  List<ServiceControlEvent> history(
      @Param("operatorId") UUID operatorId, @Param("limit") int limit);
}
