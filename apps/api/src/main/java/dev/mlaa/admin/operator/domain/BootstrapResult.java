package dev.mlaa.admin.operator.domain;

/**
 * 설치 명령 한 번의 결과 — 결과 줄에는 링크 · 코드 · 주소 원문이 없다.
 *
 * @param state 실행 뒤 상태
 * @param exitCode 종료 코드 — 0 끝남(바뀐 것 있음 · 없음), 1 멈춤 · 거부(바뀐 것 없음), 2 메일을 보내지 못함(바뀐 것은 남음 · 다시 보내기로)
 * @param line 결과 줄
 */
public record BootstrapResult(BootstrapState state, int exitCode, String line) {

  public static final int OK = 0;
  public static final int STOPPED = 1;
  public static final int MAIL_FAILED = 2;
}
