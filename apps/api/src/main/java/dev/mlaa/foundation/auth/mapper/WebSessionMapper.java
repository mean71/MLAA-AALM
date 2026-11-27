package dev.mlaa.foundation.auth.mapper;

import dev.mlaa.foundation.auth.domain.MyAccount;
import dev.mlaa.foundation.auth.domain.StoredSession;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 로그인 세션과 내 계정 · 내 권한 읽기 */
@Mapper
public interface WebSessionMapper {

  /** 토큰 해시로 한 줄(인증 범위) */
  @Nullable StoredSession byToken(@Param("tokenHash") byte[] tokenHash);

  void insert(
      @Param("id") UUID id,
      @Param("organizationId") UUID organizationId,
      @Param("tokenHash") byte[] tokenHash,
      @Param("linkId") UUID linkId,
      @Param("at") OffsetDateTime at);

  void touch(@Param("id") UUID id, @Param("at") OffsetDateTime at);

  void revoke(@Param("id") UUID id, @Param("at") OffsetDateTime at);

  @Nullable MyAccount me(@Param("accountId") UUID accountId);

  int authzVersion(@Param("organizationId") UUID organizationId);

  /** 끊지 않은 역할 할당이 허용하는 행위(조직 범위, 프로젝트를 주면 그 프로젝트 범위까지) */
  List<String> allowedActions(
      @Param("accountId") UUID accountId, @Param("projectId") @Nullable UUID projectId);

  boolean projectVisible(@Param("projectId") UUID projectId);

  /** 프로젝트의 기록 종류 규칙 — 종류와 쓰기 행위 */
  List<KindAction> kindActions(@Param("projectId") UUID projectId);

  /**
   * 기록 종류 하나의 쓰기 행위.
   *
   * @param kind 기록 종류
   * @param action 쓰기 행위
   */
  record KindAction(String kind, String action) {}
}
