package dev.mlaa.admin.operator.domain;

/** 설치 상태 — 저장하지 않고 DB 함수(운영 조직 있음 · 서비스 관리자 계정의 쓰는 패스키 수)로 계산한다 */
public enum BootstrapState {
  /** 운영 조직 없음 */
  NOT_INSTALLED("설치 전"),
  /** 운영 조직 있음 · 서비스 관리자 계정의 패스키 0 */
  WAITING("첫 관리자 대기"),
  /** 서비스 관리자 계정의 패스키 1 이상 */
  DONE("설치 끝");

  private final String label;

  BootstrapState(String label) {
    this.label = label;
  }

  public String label() {
    return label;
  }

  /**
   * 함수 결과에서 상태를 정한다.
   *
   * @param operatorExists 운영 조직이 있나
   * @param adminPasskeys 서비스 관리자 계정의 쓰는 패스키 수
   */
  public static BootstrapState of(boolean operatorExists, long adminPasskeys) {
    if (!operatorExists) {
      return NOT_INSTALLED;
    }
    return adminPasskeys > 0 ? DONE : WAITING;
  }
}
