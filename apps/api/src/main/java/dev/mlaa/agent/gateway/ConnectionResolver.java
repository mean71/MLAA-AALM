package dev.mlaa.agent.gateway;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 입구에 들어온 요청에서 호출한 연결을 알아내는 자리 — 요청의 증명(토큰)을 확인해 연결과 그 프로젝트를 돌려준다. 인증 사슬이 채운다.
 *
 * <p>이 자리를 채우는 것이 없으면 입구는 켜지지 않는다.
 */
public interface ConnectionResolver {

  /**
   * 요청의 증명으로 연결을 확인한다.
   *
   * @param projectId 주소가 가리킨 프로젝트
   * @return 확인된 연결(연결의 프로젝트가 주소의 프로젝트와 같아야 한다) — 증명이 없거나 틀리면 null
   */
  @Nullable AgentConnection resolve(UUID projectId, HttpServletRequest request);

  /** 확인하지 못한 요청에 줄 WWW-Authenticate 값 */
  default String challenge(UUID projectId) {
    return "Bearer";
  }
}
