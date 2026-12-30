package dev.mlaa.foundation.records.spi;

import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 종류 고유 검사 — 칸의 형 · 필수 · 코드 값(종류 정의)으로는 가릴 수 없는, 다른 기록을 따라가야 하는 규칙(계층의 순환 · 놓을 수 있는 자리 같은 것)을 그 종류를
 * 가진 모듈이 채운다.
 *
 * <p>기록 엔진이 값을 검증한 뒤, 버전을 넣기 전에 같은 트랜잭션에서 부른다 — 만들기 · 고치기 · 변경 요청 반영 · 복원이 모두 같은 검사를 지난다. 어긋나면 칸
 * 경로(「/field_values/칸」)와 함께 422로 실패한다.
 */
public interface KindChecks {

  /** 맡는 기록 종류 */
  String kind();

  /**
   * 그 종류의 새 값을 본다.
   *
   * @param projectId 프로젝트
   * @param recordId 고치는 기록(새 기록이거나 아직 정해지지 않았으면 null)
   * @param values 검증을 지난 값 묶음(줄 배열을 뺀 칸)
   */
  void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values);

  /**
   * 누가 쓰는지에 따라 달라지는 규칙이 있는 종류가 채운다(칸마다 고를 수 있는 사람이 정해진 것 같은 것). 기본은 {@link #check(UUID, UUID,
   * Map)}와 같다 — 기록 엔진은 이 메서드를 부른다.
   *
   * @param current 이 쓰기를 보낸 계정
   */
  default void check(
      CurrentAccount current, UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    check(projectId, recordId, values);
  }

  /**
   * 그 종류의 딸린 줄을 본다 — 한 줄 안의 칸끼리 얽힌 규칙(한 칸의 값에 따라 다른 칸이 필요함 같은 것). 기본은 보지 않는다.
   *
   * @param projectId 프로젝트
   * @param recordId 고치는 기록(새 기록이면 null)
   * @param lines 검증을 지난 줄 배열(배열 이름 → 줄들)
   */
  default void checkLines(
      UUID projectId, @Nullable UUID recordId, Map<String, List<Map<String, Object>>> lines) {}

  /**
   * 줄 검사가 가리키는 기록이 휴지통에 없음을 보는 줄 칸의 키 — 엔진은 저장 · 꺼내기에서 이 칸이 새로 가리키는 대상을 공유 잠금한 뒤 {@link
   * #checkLines} · {@link #checkWithLines}를 다시 부른다(대상을 휴지통에 넣는 중이면 그 커밋 뒤 값으로 본다). 휴지통을 거부하지 않는 줄
   * 칸은 넣지 않는다. 기본은 없음
   */
  default Set<String> trashCheckedLineFields() {
    return Set.of();
  }

  /**
   * 머리의 칸과 딸린 줄이 얽힌 규칙(줄이 가리키는 것이 머리의 칸이 고른 것에 속해야 함 같은 것)을 본다. 기본은 보지 않는다.
   *
   * @param projectId 프로젝트
   * @param recordId 고치는 기록(새 기록이면 null)
   * @param values 검증을 지난 값 묶음(줄 배열을 뺀 칸)
   * @param lines 검증을 지난 줄 배열(배열 이름 → 줄들)
   */
  default void checkWithLines(
      UUID projectId,
      @Nullable UUID recordId,
      Map<String, Object> values,
      Map<String, List<Map<String, Object>>> lines) {}

  /**
   * 값과 딸린 줄을 함께 보고 서버가 정하는 칸을 채운다 — 칸과 줄에 걸친 규칙(추천이 선택지 하나를 가리킴 같은 것), 앞 버전에 비춘 규칙(닫힌 기록은 고치지 못함 같은
   * 것). 위의 두 검사 뒤에 부른다. 기본은 아무 일도 하지 않는다.
   *
   * @param current 이 쓰기를 보낸 계정(보낸 계정이 없는 길이면 null)
   * @param recordId 고치는 기록(새 기록이면 null)
   * @param values 검증을 지난 값 묶음(줄 배열을 뺀 칸)
   * @param lines 검증을 지난 줄 배열 — 서버가 정하는 칸은 여기에 넣는다
   */
  default void arrange(
      @Nullable CurrentAccount current,
      UUID projectId,
      @Nullable UUID recordId,
      Map<String, Object> values,
      Map<String, List<Map<String, Object>>> lines) {}

  /**
   * 있는 기록의 새 값 묶음을 정의 검증 앞에서 본다 — 고치기(값 묶음 · 칸 경로) · 되돌리기 · 변경 요청 반영이 부른다. 다른 표를 봐야 하는 거부를 검증 오류보다
   * 먼저 내야 할 때만 쓴다(종류의 상태 거부를 값 검증 오류보다 앞에 보일 때). 기본은 보지 않는다.
   *
   * @param projectId 프로젝트
   * @param recordId 고치는 기록
   * @param values 넣으려는 값 묶음(아직 검증 전)
   */
  default void beforeValues(UUID projectId, UUID recordId, Map<String, Object> values) {}

  /**
   * 지우기 앞 — 값 검사 · 승인본 판정보다 먼저 부른다. 에이전트 지우기 도구의 미리보기 길도 같은 단계를 지난다. 기본은 보지 않는다.
   *
   * @param projectId 프로젝트
   * @param recordId 지우는 기록
   * @param toTrash 승인된 적이 없어 휴지통으로 가는가(아니면 상태 「폐기」의 새 버전)
   */
  default void beforeDelete(UUID projectId, UUID recordId, boolean toTrash) {}

  /**
   * 이 종류를 휴지통에 넣을 때 세어 막는, 이 종류를 가리키는 종류(없으면 null) — 휴지통 짝의 원천은 이것 하나다. 이 종류의 {@link
   * #beforeDelete}가 이 종류로 가리키는 기록을 세어 막고, 엔진은 가리키는 종류의 기록을 휴지통에서 꺼낼 때 그 기록이 이 종류로 이은 링크의 상대를 공유
   * 잠금하며 휴지통에 없음을 본다. 이 짝만 「먼저 잇고 뒤에 대상을 휴지통에 넣는」 차례로도 생기지 않는 상태라 꺼낼 때 막는다. 기본은 없음
   */
  default @Nullable String trashGuardedBy() {
    return null;
  }

  /**
   * 이 고치기를 종류의 쓰기 행위가 아닌 다른 행위로 판정해야 하면 그것(결정의 반려처럼 승인하는 사람의 일). 없으면 null — 종류의 쓰기 행위로 판정한다. 기본은
   * 없음.
   *
   * @param before 고치기 앞의 값 묶음
   * @param after 이번에 넣으려는 값 묶음(아직 검증 전)
   */
  default @Nullable Judged judgedAs(Map<String, Object> before, Map<String, Object> after) {
    return null;
  }

  /**
   * 다른 행위의 판정.
   *
   * @param actionId 판정할 행위
   * @param fields 그 행위만으로 바꿀 수 있는 칸 — 이 밖의 것(제목 · 다른 칸 · 줄)을 함께 바꾸면 종류의 쓰기 행위도 있어야 한다
   */
  record Judged(String actionId, Set<String> fields) {}
}
