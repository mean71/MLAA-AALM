package dev.mlaa.foundation.auth.mapper;

import dev.mlaa.foundation.auth.domain.AgentCredential;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.jspecify.annotations.Nullable;

/** 에이전트 연결과 자격 — 해시만 읽고 쓴다 */
@Mapper
public interface AgentTokenMapper {

  /** 접근 토큰 해시의 줄이 속한 조직(인증 범위 — 그 줄 하나만 보인다) */
  @Nullable UUID organizationByAccess(@Param("hash") byte[] hash);

  /** 접근 토큰 해시의 자격(조직 맥락) */
  @Nullable AgentCredential byAccess(@Param("hash") byte[] hash);

  /** 그 계정 연결의 계정이 책임지는 연결의 자격을 모두 끝낸다 — 연결을 끊기 전에 부른다 */
  void endCredentialsOfLink(@Param("linkId") UUID linkId);

  /** 그 계정 연결의 계정이 책임지는 열린 연결을 모두 끊는다 — 끊은 수 */
  int revokeConnectionsOfLink(@Param("linkId") UUID linkId);
}
