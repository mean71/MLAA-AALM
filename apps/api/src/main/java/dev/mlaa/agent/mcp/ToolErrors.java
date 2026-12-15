package dev.mlaa.agent.mcp;

import dev.mlaa.agent.policy.AgentRejection;
import dev.mlaa.global.common.MlaaException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 도구 실패를 호출자가 읽을 오류 모양(코드 · 설명)으로 바꾼다 — 내부 사정은 싣지 않는다 */
final class ToolErrors {

  private ToolErrors() {}

  static Map<String, Object> of(MlaaException e) {
    Map<String, Object> error = new LinkedHashMap<>();
    error.put("code", e.errorCode().code());
    error.put("status", e.errorCode().status().value());
    error.put("message", e.detail() == null ? e.errorCode().title() : e.detail());
    if (!e.errors().isEmpty()) {
      List<Map<String, Object>> fields =
          e.errors().stream()
              .map(i -> {
                Map<String, Object> field = new LinkedHashMap<>();
                field.put("field", i.field());
                field.put("code", i.code());
                field.put("message", i.message());
                return field;
              })
              .toList();
      error.put("fields", fields);
    }
    if (e instanceof AgentRejection rejection) {
      error.put("retry_after_seconds", rejection.retryAfterSeconds());
      error.put("remaining", rejection.remaining());
    }
    return Map.of("error", error);
  }

  /** 문 시간 상한에 닿아 멈춘 호출 — 범위를 좁혀 다시 부르게 한다 */
  static Map<String, Object> timedOut() {
    return Map.of(
        "error",
        Map.of(
            "code", "statement_timeout", "message", "요청이 오래 걸려 멈췄습니다 — 거르기나 쪽 크기로 범위를 좁혀 다시 부르세요"));
  }

  static Map<String, Object> internal() {
    return Map.of("error", Map.of("code", "internal_error", "message", "서버에서 처리하지 못했습니다"));
  }
}
