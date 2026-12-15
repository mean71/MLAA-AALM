package dev.mlaa.global.port;

import jakarta.servlet.Filter;
import java.util.List;

/** 에이전트 인가가 보안 사슬에 끼우는 것 — 사슬의 모양은 보안 설정이, 내용은 인증 모듈이 갖는다. */
public interface AgentSecurityPort {

  /** 인가 서버 경로의 필터(차례대로): 속도 제한 · 클라이언트 확인 · 토큰 · 철회 */
  List<Filter> authorizationServerFilters();

  /**
   * 에이전트 입구가 열렸는가(설정 mlaa.agent.mcp.enabled, 시동 때 한 번). 닫혔으면 인가 서버 · 입구 사슬이 받는 주소 전부(메타데이터 · 인가 ·
   * 동의 · 토큰 · 철회 · MCP)가 없는 경로와 같은 404다 — 광고도 받기도 하지 않는다
   */
  boolean entryOpen();

  /** 에이전트 입구가 받는 출처(Origin 머리가 있을 때만 본다) */
  String allowedOrigin();

  /** 사람 API에 온 접근 토큰 — 거절하면서 남긴다. 토큰 원문은 적지 않는다 */
  void bearerOnHumanApi(String token);
}
