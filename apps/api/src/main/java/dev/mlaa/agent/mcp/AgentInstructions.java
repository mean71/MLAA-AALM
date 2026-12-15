package dev.mlaa.agent.mcp;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;

/**
 * 서버 안내문(resources/agent/instructions.md) — MCP 초기화 응답의 {@code instructions}로 보낸다.
 *
 * <p>파일 머리({@code ---}로 둘러싼 줄)의 {@code version}은 안내문의 판이고 본문만 보낸다. 판은 초기화 · 도구 목록 응답의 메타에 실어, 에이전트가
 * 어느 안내문을 받았는지 응답에서 알 수 있게 한다. 안내문은 코드 안 문자열로 두지 않는다 — 글을 고치면 판을 올린다.
 *
 * @param version 안내문의 판(1부터)
 * @param text 보낼 본문
 */
record AgentInstructions(int version, String text) {

  /** 안내문 자리 */
  static final String LOCATION = "agent/instructions.md";

  private static final String FENCE = "---";

  AgentInstructions {
    if (version < 1) {
      throw new IllegalStateException("서버 안내문의 version은 1 이상이어야 한다");
    }
    if (text == null || text.isBlank()) {
      throw new IllegalStateException("서버 안내문 본문이 비었다");
    }
  }

  /** 자원에서 읽는다 — 없거나 꼴이 틀리면 시동을 멈춘다 */
  static AgentInstructions load() {
    try (InputStream in = new ClassPathResource(LOCATION).getInputStream()) {
      return parse(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalStateException("서버 안내문을 읽지 못했다: " + LOCATION, e);
    }
  }

  /** 머리와 본문을 가른다 */
  static AgentInstructions parse(String raw) {
    String source = raw.replace("\r\n", "\n");
    if (!source.startsWith(FENCE + "\n")) {
      throw new IllegalStateException("서버 안내문 머리가 없다 — 첫 줄은 " + FENCE);
    }
    int end = source.indexOf("\n" + FENCE + "\n", FENCE.length());
    if (end < 0) {
      throw new IllegalStateException("서버 안내문 머리가 닫히지 않았다");
    }
    Integer version = null;
    for (String line : source.substring(FENCE.length() + 1, end).lines().toList()) {
      int colon = line.indexOf(':');
      if (colon > 0 && line.substring(0, colon).strip().equals("version")) {
        try {
          version = Integer.valueOf(line.substring(colon + 1).strip());
        } catch (NumberFormatException e) {
          throw new IllegalStateException("서버 안내문 version이 정수가 아니다: " + line, e);
        }
      }
    }
    if (version == null) {
      throw new IllegalStateException("서버 안내문 머리에 version이 없다");
    }
    return new AgentInstructions(version, source.substring(end + FENCE.length() + 2).strip());
  }
}
