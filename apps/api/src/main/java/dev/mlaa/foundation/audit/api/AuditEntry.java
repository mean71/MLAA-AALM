package dev.mlaa.foundation.audit.api;

import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 감사 한 줄의 「무엇을」 — 행위 · 대상 · 앞뒤 판 · 판정 근거. 주체와 판정은 따로 넘긴다.
 *
 * @param actionId 주인 서비스의 행위 ID
 * @param targetKind 대상 종류 — DB 허용 값만, 모르면 없음(조회는 대상 ID로 범위를 푼다)
 * @param targetId 서버가 확인한 대상. 거부 감사에는 이미 커밋된 대상만
 * @param fromVersion 잠근 뒤의 기준 판
 * @param toVersion 실제로 생긴 새 판 — 거부에는 없음
 * @param basis 판정 근거 요약(할당 · 역할 판 등 고정 키만). 주체 종류는 감사 쓰기가 덧붙인다
 * @param sourceVersion 판정에 쓴 권한 판 — 없으면 쓰는 때의 조직 권한 판
 */
public record AuditEntry(
    String actionId,
    @Nullable String targetKind,
    @Nullable UUID targetId,
    @Nullable Integer fromVersion,
    @Nullable Integer toVersion,
    @Nullable String basis,
    @Nullable Integer sourceVersion) {

  /** 부르는 쪽이 넘길 수 있는 근거 길이 — DB 상한 500에서 감사 쓰기가 덧붙이는 주체 종류 몫을 뺐다 */
  public static final int BASIS_MAX = 450;

  public AuditEntry {
    Objects.requireNonNull(actionId, "행위");
    if (basis != null && basis.length() > BASIS_MAX) {
      // 잘라서 근거를 잃지 않는다 — 쓰기 전에 실패시킨다
      throw new IllegalArgumentException("감사 근거가 너무 길다");
    }
  }

  public static AuditEntry of(String actionId, @Nullable UUID targetId) {
    return new AuditEntry(actionId, null, targetId, null, null, null, null);
  }

  public AuditEntry versions(@Nullable Integer from, @Nullable Integer to) {
    return new AuditEntry(actionId, targetKind, targetId, from, to, basis, sourceVersion);
  }

  public AuditEntry judged(@Nullable String basis, @Nullable Integer sourceVersion) {
    return new AuditEntry(
        actionId, targetKind, targetId, fromVersion, toVersion, basis, sourceVersion);
  }
}
