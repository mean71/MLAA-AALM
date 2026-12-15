package dev.mlaa.global.testing;

import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 시험이 모은 표준 출력에서 한 줄 JSON 로그를 읽는다. 칸 이름에 점이 있으면 평평한 칸과 겹친 칸을 모두 찾는다. */
public final class LogLines {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private LogLines() {}

  /** JSON으로 읽히는 줄만 */
  public static List<JsonNode> parse(String output) {
    List<JsonNode> lines = new ArrayList<>();
    for (String line : output.lines().toList()) {
      String trimmed = line.strip();
      if (!trimmed.startsWith("{")) {
        continue;
      }
      try {
        lines.add(JSON.readTree(trimmed));
      } catch (RuntimeException ignored) {
        // 한 줄 JSON이 아닌 출력(시험 도구의 글 등)은 건너뛴다
      }
    }
    return lines;
  }

  /** 칸 값 — 없으면 null */
  public static @Nullable String field(JsonNode line, String name) {
    JsonNode flat = line.get(name);
    if (flat != null && !flat.isNull()) {
      return flat.isValueNode() ? flat.asString() : flat.toString();
    }
    JsonNode at = line;
    for (String part : name.split("\\.", -1)) {
      at = at == null ? null : at.get(part);
    }
    return at == null || at.isNull() || !at.isValueNode() ? null : at.asString();
  }

  /** 요청 한 줄 로그만 */
  public static List<JsonNode> accessLines(String output) {
    return parse(output).stream().filter(line -> "요청 끝".equals(field(line, "message"))).toList();
  }
}
