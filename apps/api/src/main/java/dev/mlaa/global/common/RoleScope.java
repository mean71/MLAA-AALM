package dev.mlaa.global.common;

import org.jspecify.annotations.Nullable;

/**
 * 역할 할당의 범위 = 역할의 범위 종류. 역할마다 범위 종류는 하나이고(조직 · 프로젝트), 할당은 그 범위로만 한다 — 프로젝트 역할을 조직 범위로 주면 조직 안 모든
 * 프로젝트에 효력이 나므로 받지 않는다. 범위가 섞인 역할은 범위를 하나로 정할 수 없어 주지 않는다.
 */
public final class RoleScope {

  private RoleScope() {}

  /**
   * 요청한 범위가 역할의 범위와 같은지 본다.
   *
   * @param roleScope 역할의 범위 종류(허용 행위에서 계산 — 섞였으면 null)
   * @param requested 요청한 할당 범위 종류
   * @param field 오류를 가리킬 요청 칸
   */
  public static void require(@Nullable String roleScope, String requested, String field) {
    if (roleScope == null) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, field, "범위가 하나로 정해지지 않은 역할이라 줄 수 없습니다");
    }
    if (!roleScope.equals(requested)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, field, "이 역할은 " + roleScope + " 범위로만 줍니다");
    }
  }
}
