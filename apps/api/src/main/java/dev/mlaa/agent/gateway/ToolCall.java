package dev.mlaa.agent.gateway;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * 도구 호출 하나.
 *
 * @param tool 도구 이름
 * @param requestId 호출의 요청 ID(1~200자) — 없으면 서버가 만든다
 * @param mode 쓰기 도구의 방식 — 비면 미리보기(저장하지 않고 결과만)
 * @param arguments 도구가 받은 인자
 */
public record ToolCall(
    String tool, @Nullable String requestId, @Nullable Mode mode, Map<String, Object> arguments) {

  /** 쓰기 도구의 방식 */
  public enum Mode {
    /** 같은 연산을 저장 없이 돌려 결과만 */
    PREVIEW,
    /** 저장한다 */
    CONFIRM
  }

  /** 접근 기록에 남기는 요청 ID의 최대 길이 */
  public static final int REQUEST_ID_MAX = 200;

  public ToolCall {
    arguments = arguments == null ? Map.of() : arguments;
  }
}
