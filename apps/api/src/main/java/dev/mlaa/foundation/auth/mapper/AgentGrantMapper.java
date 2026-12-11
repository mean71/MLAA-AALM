package dev.mlaa.foundation.auth.mapper;

import dev.mlaa.foundation.auth.domain.AgentClient;
import dev.mlaa.foundation.auth.domain.AgentConnectionRow;
import dev.mlaa.foundation.auth.domain.AgentGrant;
import dev.mlaa.foundation.auth.domain.AgentRequest;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 에이전트 인가의 읽기 · 쓰기 — 토큰 · 코드 · 인가 요청 ID는 해시로만 다룬다 */
@Mapper
public interface AgentGrantMapper {

  @Nullable AgentClient client(@Param("id") UUID id);

  /** 1분 창 · 하루 묶음의 셈 — 이번까지의 수 */
  int hit(
      @Param("bucket") String bucket,
      @Param("keyHash") byte[] keyHash,
      @Param("windowStart") OffsetDateTime windowStart);

  void insertRequest(
      @Param("id") UUID id,
      @Param("handleHash") byte[] handleHash,
      @Param("clientId") UUID clientId,
      @Param("redirectUri") String redirectUri,
      @Param("scope") String scope,
      @Param("resource") String resource,
      @Param("state") @Nullable String state,
      @Param("codeChallenge") String codeChallenge,
      @Param("now") OffsetDateTime now,
      @Param("expiresAt") OffsetDateTime expiresAt);

  /** 기한이 남고 쓰지 않은 요청(그 해시에 묶인 인증 범위) */
  @Nullable AgentRequest request(
      @Param("handleHash") byte[] handleHash, @Param("now") OffsetDateTime now);

  /** 처음 연 계정을 적는다 — 이미 적힌 계정은 바꾸지 않는다 */
  void bindRequest(@Param("handleHash") byte[] handleHash, @Param("accountId") UUID accountId);

  /** 한 번 쓰기 — 이 계정의, 기한이 남고 안 쓴 줄만. 바뀐 줄 수 */
  int useRequest(
      @Param("handleHash") byte[] handleHash,
      @Param("accountId") UUID accountId,
      @Param("now") OffsetDateTime now);

  void deleteRequest(@Param("handleHash") byte[] handleHash);

  int purgeRequests(@Param("now") OffsetDateTime now);

  /** 이 조직의 프로젝트 이름 — 없으면 null */
  @Nullable String projectName(@Param("projectId") UUID projectId);

  /** 같은 계정 × 프로젝트 × 프로그램의 연결(잠금) — 없으면 null */
  @Nullable UUID connectionId(
      @Param("accountId") UUID accountId,
      @Param("projectId") UUID projectId,
      @Param("clientId") UUID clientId);

  /** 연결의 쓰기 범위 */
  boolean connectionWrite(@Param("id") UUID id);

  void insertConnection(
      @Param("organizationId") UUID organizationId,
      @Param("id") UUID id,
      @Param("clientId") UUID clientId,
      @Param("accountId") UUID accountId,
      @Param("projectId") UUID projectId,
      @Param("name") String name,
      @Param("write") boolean write,
      @Param("approvalId") UUID approvalId);

  void reconnect(
      @Param("id") UUID id,
      @Param("name") String name,
      @Param("write") boolean write,
      @Param("approvalId") UUID approvalId);

  /** 연결을 끊는다 — 이미 끊었으면 0 */
  int revokeConnection(@Param("id") UUID id);

  /** 연결의 자격 · 코드를 모두 지금으로 끝낸다 */
  void endCredentials(@Param("connectionId") UUID connectionId);

  /** 그 자격과 거기서 갈라진 자격을 모두 끝낸다 */
  void endChain(@Param("credentialId") UUID credentialId);

  void endAccess(@Param("credentialId") UUID credentialId);

  /** 아직 살아 있는 코드 · 새로 고침 자격이 있는가 */
  boolean alive(@Param("connectionId") UUID connectionId, @Param("now") OffsetDateTime now);

  void insertCode(
      @Param("organizationId") UUID organizationId,
      @Param("id") UUID id,
      @Param("connectionId") UUID connectionId,
      @Param("approvalId") UUID approvalId,
      @Param("audience") String audience,
      @Param("codeHash") byte[] codeHash,
      @Param("codeChallenge") String codeChallenge,
      @Param("redirectUri") String redirectUri,
      @Param("expiresAt") OffsetDateTime expiresAt);

  /** 해시(코드 · 접근 · 새로 고침)의 줄이 속한 조직(그 해시에 묶인 인증 범위) */
  @Nullable UUID organizationByHash(@Param("hash") byte[] hash);

  /** 조직 맥락에서 줄을 잠그고 읽는다. column은 code_hash · access_hash · refresh_hash */
  @Nullable AgentGrant lockByCode(@Param("hash") byte[] hash);

  @Nullable AgentGrant lockByRefresh(@Param("hash") byte[] hash);

  @Nullable AgentGrant lockByAccess(@Param("hash") byte[] hash);

  /** 코드를 토큰으로 바꾼다 — 아직 안 쓴 코드만, 바뀐 줄 수 */
  int exchange(
      @Param("id") UUID id,
      @Param("now") OffsetDateTime now,
      @Param("accessHash") byte[] accessHash,
      @Param("expiresAt") OffsetDateTime expiresAt,
      @Param("refreshHash") byte[] refreshHash,
      @Param("refreshExpiresAt") OffsetDateTime refreshExpiresAt);

  /** 앞 줄을 바꾼 것으로 적고 접근 토큰을 끝낸다 */
  void rotated(@Param("id") UUID id, @Param("now") OffsetDateTime now);

  void insertRotation(
      @Param("organizationId") UUID organizationId,
      @Param("id") UUID id,
      @Param("previous") AgentGrant previous,
      @Param("accessHash") byte[] accessHash,
      @Param("expiresAt") OffsetDateTime expiresAt,
      @Param("refreshHash") byte[] refreshHash,
      @Param("refreshExpiresAt") OffsetDateTime refreshExpiresAt,
      @Param("sealed") byte[] sealed);

  /** 바로 뒤 자격의 봉한 값 — 뒤 자격이 아직 바뀌지 않았고 살아 있을 때만 */
  List<byte[]> sealedSuccessor(
      @Param("previousId") UUID previousId, @Param("now") OffsetDateTime now);

  List<AgentConnectionRow> connectionsOf(
      @Param("accountId") UUID accountId,
      @Param("projectId") UUID projectId,
      @Param("now") OffsetDateTime now);

  boolean owns(
      @Param("connectionId") UUID connectionId,
      @Param("accountId") UUID accountId,
      @Param("projectId") UUID projectId);
}
