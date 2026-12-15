package dev.mlaa.admin.operator.mapper;

import dev.mlaa.admin.operator.domain.ProblemReportCount;
import dev.mlaa.admin.operator.domain.ProblemReportRow;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/**
 * 문제 보고 — 문의 줄은 보낸 사람의 조직 맥락에서 앱 계정이 직접 넣는다. 서비스 관리자의 접수 목록 · 상태별 건수 · 처리 상태 바꾸기는 DB 함수로만 닿는다(함수가
 * 서비스 관리자 계정 · 서비스 범위 할당을 다시 확인한다).
 */
@Mapper
public interface ProblemReportMapper {

  /** 요청 수 셈 — 고정 창 한 줄에 1을 더하고 더한 뒤의 수를 돌려준다 */
  int hit(
      @Param("bucket") String bucket,
      @Param("keyHash") byte[] keyHash,
      @Param("windowStart") OffsetDateTime windowStart);

  /** 같은 계정이 같은 보고 ID로 이미 보낸 문의의 작성 시각 — 없으면 null */
  @Nullable OffsetDateTime sentAt(@Param("id") UUID id, @Param("reporterId") UUID reporterId);

  /** 문의 한 줄 — 같은 ID가 이미 있으면 넣지 않는다. 넣은 줄 수 */
  int insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("reporterId") UUID reporterId,
      @Param("memberId") UUID memberId,
      @Param("kind") String kind,
      @Param("title") String title,
      @Param("text") String text,
      @Param("serviceVersion") String serviceVersion,
      @Param("webVersion") @Nullable String webVersion,
      @Param("browser") @Nullable String browser,
      @Param("region") @Nullable String region,
      @Param("at") OffsetDateTime at);

  /** 접수 목록 한 쪽 — 새로 온 것이 위. status: null = 모두 · 「열린 것」 = 닫힘이 아닌 것 */
  List<ProblemReportRow> page(
      @Param("operatorId") UUID operatorId,
      @Param("status") @Nullable String status,
      @Param("limit") int limit,
      @Param("offset") long offset);

  /** 처리 상태마다 문의 수 — 줄이 없는 상태는 나오지 않는다 */
  List<ProblemReportCount> counts(@Param("operatorId") UUID operatorId);

  /** 처리 상태 바꾸기 — ids는 쉼표로 이은 보고 ID. 바뀐 문의의 ID */
  List<UUID> setStatus(
      @Param("operatorId") UUID operatorId,
      @Param("ids") String ids,
      @Param("status") String status,
      @Param("at") OffsetDateTime at);
}
