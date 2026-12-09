package dev.mlaa.foundation.records.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기록별 버전 확인·값 검증·저장. 쓰기 틀이 정한 차례로 같은 트랜잭션에서 호출한다. */
public interface WriteStep<T> {
  void validate();

  void checkVersion();

  T apply();

  UUID targetId(T result);

  /** 확인된 기준 판(잠근 뒤의 최신 판). 새로 만들면 없음. 거부 감사에도 남는다. */
  default @Nullable Integer baseVersion() {
    return null;
  }

  /** 저장으로 실제로 생긴 새 판 */
  default @Nullable Integer newVersion(T result) {
    return null;
  }

  /** 감사 줄에 붙일 처리 종류(고정 낱말) — 버전이 생기지 않는 쓰기만 정한다. 없으면 없음 */
  default @Nullable String auditNote() {
    return null;
  }

  /**
   * 결과 요지의 형 — 결과가 곧 요지(ID · 버전 · 줄 열쇠처럼 응답을 다시 만들 칸만, 비밀값 · 본문 글 없음)인 쓰기가 정한다. 같은 요청이 다시 오면 요청 기록의
   * 요지를 이 형으로 읽어 응답을 다시 만든다. 없으면 요청 기록을 쓰지 않는다.
   */
  default @Nullable Class<T> resultType() {
    return null;
  }
}
