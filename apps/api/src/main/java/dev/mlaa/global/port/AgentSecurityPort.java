package dev.mlaa.global.port;

import jakarta.servlet.Filter;
import java.util.List;

/** 에이전트 인가가 보안 사슬에 끼우는 것 — 사슬의 모양은 보안 설정이, 내용은 인증 모듈이 갖는다. */
public interface AgentSecurityPort {

  /** 인가 서버 경로의 필터(차례대로): 속도 제한 · 클라이언트 확인 · 토큰 · 철회 */
  List<Filter> authorizationServerFilters();

  /** 에이전트 입구가 받는 출처(Origin 머리가 있을 때만 본다) */
  String allowedOrigin();

  /** 사람 API에 온 접근 토큰 — 거절하면서 남긴다. 토큰 원문은 적지 않는다 */
  void bearerOnHumanApi(String token);
}
