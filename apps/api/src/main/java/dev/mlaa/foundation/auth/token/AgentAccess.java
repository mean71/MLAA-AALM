package dev.mlaa.foundation.auth.token;

import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 접근 토큰으로 에이전트 연결을 확인한다. 저장해 둔 것은 해시뿐이고, 확인은 호출마다 DB에서 한다 — 끊거나 막은 것은 다음 호출부터 듣는다. */
public interface AgentAccess {

  /**
   * 확인된 연결
   *
   * @param account 책임 계정으로 일하는 프로젝트 연결 주체
   * @param writeAllowed 연결이 쓰기를 허용하는가
   */
  record Granted(CurrentAccount account, boolean writeAllowed) {}

  /**
   * 토큰 해시 · 기한 · 대상 = 그 프로젝트의 주소 · 연결 · 책임 계정 · 구성원 연결 · 조직이 모두 유효할 때만 돌려준다.
   *
   * @param accessToken 접근 토큰 원문
   * @param projectId 주소가 가리킨 프로젝트
   * @return 하나라도 아니면 null
   */
  @Nullable Granted resolve(String accessToken, UUID projectId);

  /** 확인하지 못한 요청에 줄 WWW-Authenticate 값 — 보호 자원 메타데이터의 자리를 알린다 */
  String challenge(UUID projectId);
}
