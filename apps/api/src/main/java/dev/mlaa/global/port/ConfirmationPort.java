package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 사람 승인의 소비 — 승인 번호를 받는 모든 쓰기가 지나는 공통 경계. 업무 쓰기와 같은 트랜잭션에서 부른다.
 *
 * <p>검사: 사람 세션 주체 · 지금 권한 · 승인한 계정과 계정 연결 · 행위 · 범위 · 대상과 판 · 입력 지문 · 아직 쓰지 않음 · 사용 기한. 하나라도 어긋나면
 * 업무 효과 없이 거부하고 거부 감사를 남긴다.
 */
public interface ConfirmationPort {

  /**
   * 승인이 묶여야 하는 것.
   *
   * @param actionId 행위
   * @param targetKind 승인 화면을 연 대상 종류
   * @param targetId 대상
   * @param targetVersion 승인 화면을 연 대상 판
   * @param projectId 범위 — 없으면 조직
   * @param inputs 서버가 다시 계산할 입력. 내용이 고정된 대상(변경 요청)은 없음 — 그 승인에는 지문이 없어야 한다
   */
  record Binding(
      String actionId,
      String targetKind,
      @Nullable UUID targetId,
      int targetVersion,
      @Nullable UUID projectId,
      @Nullable Map<String, Object> inputs) {}

  /** 효과 없이 결속만 확인한다 — 업무 검사보다 먼저 거부해야 할 때. 소비는 {@link #consume}로 따로 한다. */
  void verify(CurrentAccount current, @Nullable UUID approvalId, Binding binding);

  /** 결속을 다시 확인하고 한 번 사용으로 기록한다. 이미 쓴 승인이면 거부한다. */
  void consume(
      CurrentAccount current, @Nullable UUID approvalId, Binding binding, String requestKey);
}
