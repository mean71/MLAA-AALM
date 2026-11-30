package dev.mlaa.global.common;

/**
 * 요청을 보낸 주체의 종류 — 서버가 인증 결과로만 정한다. 요청 본문 · 머리글로는 바꾸지 못한다.
 *
 * <p>계정 종류(작업 · 소유자)와 다른 값이다. 계정 종류가 「작업」이어도 사람 세션이라는 증거가 아니다.
 */
public enum PrincipalKind {
  /** 유효한 로그인 세션으로 인증된 사람 */
  HUMAN_SESSION("사람 세션", "웹"),
  /** 유효한 프로젝트 연결로 인증된 에이전트 */
  PROJECT_CONNECTION("프로젝트 연결", "MCP");

  private final String label;
  private final String origin;

  PrincipalKind(String label, String origin) {
    this.label = label;
    this.origin = origin;
  }

  /** 감사 근거에 적는 이름 */
  public String label() {
    return label;
  }

  /** 이 주체가 들어온 입구 — 감사 출처의 기존 허용 값 */
  public String origin() {
    return origin;
  }
}
