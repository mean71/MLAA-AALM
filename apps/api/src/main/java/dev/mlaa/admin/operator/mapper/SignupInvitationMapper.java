package dev.mlaa.admin.operator.mapper;

import dev.mlaa.admin.operator.domain.SignupInvitationEvent;
import dev.mlaa.admin.operator.domain.SignupInvitationRow;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/**
 * 가입 초대 — 초대 줄은 앱 계정이 직접 넣고 읽는다. 발급 · 회수 사건은 조직 밖 사건에 넣기만 하고, 읽을 때는 초대 사건 읽기 함수로만 닿는다(함수가 서비스 관리자
 * 계정 · 서비스 범위 할당을 다시 확인한다).
 */
@Mapper
public interface SignupInvitationMapper {

  /** 운영 제어 「신규 초대」의 지금 값 — 줄이 없으면 null(멈추지 않음) */
  @Nullable String newInvitationControl();

  void insert(
      @Param("id") UUID id,
      @Param("codeHash") byte[] codeHash,
      @Param("expire") OffsetDateTime expire,
      @Param("issuerId") UUID issuerId,
      @Param("memo") @Nullable String memo);

  /** 회수 — 안 쓰였고 회수되지 않았고 기한 안인 줄만. 바뀐 줄 수 */
  int revoke(@Param("id") UUID id, @Param("now") OffsetDateTime now);

  /** 초대 하나 — 없으면 null */
  @Nullable SignupInvitationRow one(@Param("id") UUID id, @Param("now") OffsetDateTime now);

  /** 발급 · 회수 사건 한 줄 */
  void insertEvent(
      @Param("id") UUID id,
      @Param("kind") String kind,
      @Param("operatorId") UUID operatorId,
      @Param("action") String action,
      @Param("target") UUID target,
      @Param("reason") @Nullable String reason,
      @Param("at") OffsetDateTime at);

  /** 목록 한 쪽 — 새로 만든 것이 위 */
  List<SignupInvitationRow> page(
      @Param("status") @Nullable String status,
      @Param("now") OffsetDateTime now,
      @Param("limit") int limit,
      @Param("offset") long offset);

  int count(@Param("status") @Nullable String status, @Param("now") OffsetDateTime now);

  /** 넘긴 초대들의 발급 · 회수 사건 — ids는 쉼표로 이은 초대 ID */
  List<SignupInvitationEvent> events(
      @Param("operatorId") UUID operatorId, @Param("ids") String ids);
}
