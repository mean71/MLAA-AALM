package dev.mlaa.admin.operator.domain;

/**
 * DB 함수 `operator_state()`의 한 줄 — 수 · 참거짓만.
 *
 * @param operatorExists 운영 조직(고정 ID)이 있나
 * @param adminPasskeys 서비스 관리자 계정의 쓰는 패스키 수(연결 중 · 지우지 않은 것)
 */
public record OperatorStateRow(boolean operatorExists, long adminPasskeys) {

  public BootstrapState state() {
    return BootstrapState.of(operatorExists, adminPasskeys);
  }
}
