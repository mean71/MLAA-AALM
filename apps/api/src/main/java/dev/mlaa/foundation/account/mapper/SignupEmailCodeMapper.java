package dev.mlaa.foundation.account.mapper;

import dev.mlaa.foundation.account.domain.ActivationTarget;
import dev.mlaa.foundation.account.domain.EmailCode;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 가입 전 이메일 인증번호 — 조직이 아직 없어 인증 범위(흐름 값 해시)에서만 넣고 읽고 고친다 */
@Mapper
public interface SignupEmailCodeMapper {

  void insert(
      @Param("id") UUID id,
      @Param("addressHash") byte[] addressHash,
      @Param("codeHash") byte[] codeHash,
      @Param("expiresAt") OffsetDateTime expiresAt,
      @Param("sentAt") OffsetDateTime sentAt,
      @Param("intent") UUID intent,
      @Param("flowHash") byte[] flowHash);

  /** 조직이 있는 용도(활성화)의 번호를 넣는다 — 조직 맥락에서 */
  void insertForMember(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("memberId") UUID memberId,
      @Param("addressHash") byte[] addressHash,
      @Param("codeHash") byte[] codeHash,
      @Param("expiresAt") OffsetDateTime expiresAt,
      @Param("sentAt") OffsetDateTime sentAt,
      @Param("intent") UUID intent,
      @Param("flowHash") byte[] flowHash);

  /** 그 흐름의 가장 새 번호(잠그지 않음 — 인증 범위에서 조직을 알아내려고) */
  @Nullable EmailCode peek(@Param("flowHash") byte[] flowHash);

  /** 그 줄을 잠그고 읽는다 */
  @Nullable EmailCode byIdForUpdate(@Param("id") UUID id);

  /** 활성화 코드 해시로 대상을 찾는다(인증 범위) */
  @Nullable ActivationTarget activationTarget(
      @Param("hash") byte[] hash, @Param("now") OffsetDateTime now);

  @Nullable String memberEmail(@Param("memberId") UUID memberId);

  void markEmailVerified(
      @Param("memberId") UUID memberId,
      @Param("at") OffsetDateTime at,
      @Param("addressHash") byte[] addressHash);

  /** 그 흐름의 가장 새 번호를 잠그고 읽는다. 없으면 null */
  @Nullable EmailCode latestForUpdate(@Param("flowHash") byte[] flowHash);

  void addTry(@Param("id") UUID id);

  void markUsed(@Param("id") UUID id, @Param("usedAt") OffsetDateTime usedAt);

  /** 유효한 가입 초대인가(기한 안 · 회수 안 됨 · 쓰지 않음) */
  boolean invitationUsable(@Param("codeHash") byte[] codeHash, @Param("now") OffsetDateTime now);

  /** 창 안의 횟수를 하나 올리고 올린 뒤의 수를 돌려준다 */
  int hit(
      @Param("bucket") String bucket,
      @Param("keyHash") byte[] keyHash,
      @Param("windowStart") OffsetDateTime windowStart);
}
