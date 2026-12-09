package dev.mlaa.foundation.audit.toolcall;

import dev.mlaa.global.common.CurrentAccount;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 에이전트 도구 호출의 기록 자리 — 접근 기록(추가만)을 쓰고, 1분 창 한도를 셀 원천을 읽고, 관문의 거부를 감사에 남긴다.
 *
 * <p>모두 업무 트랜잭션과 따로 된 트랜잭션이다 — 미리보기나 되돌려진 처리의 기록도 남는다. 부르는 쪽은 업무 트랜잭션이 끝난 뒤에 부른다.
 */
public interface ToolCallLog {

  /** 접근 결과 */
  enum Result {
    ALLOWED("허용"),
    DENIED("거부"),
    FAILED("실패"),
    /** 같은 연산을 저장 없이 돌려 결과만 돌려줌 */
    PREVIEW("미리보기");

    private final String label;

    Result(String label) {
      this.label = label;
    }

    /** DB에 저장하는 값 */
    public String label() {
      return label;
    }
  }

  /** 관문이 거부한 까닭 */
  enum Refusal {
    NOT_VISIBLE,
    ACTION_NOT_PERMITTED,
    PERMISSION_VERSION_CHANGED,
    OUT_OF_SCOPE
  }

  /**
   * 대상 기록과 그때 버전.
   *
   * @param recordId 기록
   * @param version 버전 — 대상 하나의 줄에서만 비울 수 있다(돌려준 줄은 반드시 있다)
   */
  record Target(UUID recordId, @Nullable Integer version) {}

  /**
   * 접근 기록 한 줄. 본문 · 토큰 · 검색어 원문을 담는 칸이 없다.
   *
   * @param organizationId 조직
   * @param connectionId 에이전트 연결
   * @param requestId 호출의 요청 ID
   * @param tool 도구 이름
   * @param actionId 판정한 행위
   * @param target 하나짜리 조회 · 쓰기의 대상(커밋된 기록만) — 없으면 null
   * @param at 호출 시각
   * @param result 결과
   * @param returned 돌려준 기록들(목록) — 차례대로
   */
  record Entry(
      UUID organizationId,
      UUID connectionId,
      String requestId,
      String tool,
      String actionId,
      @Nullable Target target,
      Instant at,
      Result result,
      List<Target> returned) {}

  /**
   * 창 안의 호출 하나.
   *
   * @param connectionId 연결
   * @param tool 도구
   * @param at 시각
   */
  record Call(UUID connectionId, String tool, Instant at) {}

  /** 접근 기록과 돌려준 기록 줄을 한 문장으로 넣는다 */
  void write(Entry entry);

  /** 그 조직의 {@code since} 뒤 호출(거부된 것은 빼고) — 오래된 것부터 */
  List<Call> since(UUID organizationId, Instant since);

  /**
   * 관문의 거부를 감사에 한 건 남긴다.
   *
   * @param targetId 이미 커밋된 대상(없으면 null)
   * @param sourceVersion 판정에 쓴 권한 판 — 없으면 쓰는 때의 조직 권한 판
   */
  void denied(
      CurrentAccount current,
      String actionId,
      @Nullable UUID targetId,
      Refusal refusal,
      @Nullable Integer sourceVersion);
}
