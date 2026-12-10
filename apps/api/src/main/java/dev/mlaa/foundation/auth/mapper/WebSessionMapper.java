package dev.mlaa.foundation.auth.mapper;

import dev.mlaa.foundation.auth.domain.ActionSource;
import dev.mlaa.foundation.auth.domain.KindAction;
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

  /** 그 연결의 열린 세션 모두 — 철회한 수 */
  int revokeLink(@Param("linkId") UUID linkId);

  /** 그 연결로 등록한 살아 있는 패스키 모두 — 지운 수 */
  int removeLinkPasskeys(@Param("linkId") UUID linkId);

  @Nullable MyAccount me(@Param("accountId") UUID accountId);

  /** 본인(계정 → 연결된 구성원)의 표시 이름을 고친다 — 구성원 버전이 맞을 때만, 고친 줄 수(0이면 충돌 또는 안 보임) */
  int renameMember(
      @Param("organizationId") UUID organizationId,
      @Param("accountId") UUID accountId,
      @Param("name") String name,
      @Param("version") int version);

  int authzVersion(@Param("organizationId") UUID organizationId);

  /**
   * 끊지 않은 역할 할당이 허용하는 행위와 계정에 직접 켠 행위(조직 범위, 프로젝트를 주면 그 프로젝트 범위까지). service면 범위가 서비스인 할당의 서비스 관리
   * 행위만 — 권한 판정과 같은 규칙
   */
  List<String> allowedActions(
      @Param("accountId") UUID accountId,
      @Param("projectId") @Nullable UUID projectId,
      @Param("service") boolean service);

  /** 허용된 행위마다 온 곳(역할 · 직접) — {@link #allowedActions}와 같은 조건, 같은 원천 */
  List<ActionSource> actionSources(
      @Param("accountId") UUID accountId,
      @Param("projectId") @Nullable UUID projectId,
      @Param("service") boolean service);

  boolean projectVisible(@Param("projectId") UUID projectId);

  /** 프로젝트의 기록 종류 규칙 — 종류와 쓰기 행위 */
  List<KindAction> kindActions(@Param("projectId") UUID projectId);
}
