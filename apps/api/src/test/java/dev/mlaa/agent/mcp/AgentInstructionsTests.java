package dev.mlaa.agent.mcp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** 서버 안내문 — 머리의 판과 본문을 가르고, 꼴이 틀리면 시동을 멈춘다. */
class AgentInstructionsTests {

  @Test
  void 자원의_안내문은_판과_본문이_있고_머리는_본문에_없다() {
    AgentInstructions loaded = AgentInstructions.load();

    assertThat(loaded.version()).isPositive();
    assertThat(loaded.text()).doesNotContain("version:").doesNotStartWith("---");
    assertThat(loaded.text()).contains("mode=confirm").contains("request_id");
  }

  @Test
  void 안내문이_가리키는_도구_이름은_모두_등록표에_있다() throws java.io.IOException {
    String text = AgentInstructions.load().text();
    String registry;
    try (java.io.InputStream in =
        new org.springframework.core.io.ClassPathResource("agent/tools.json").getInputStream()) {
      registry = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
    }
    java.util.regex.Matcher m =
        java.util.regex.Pattern.compile("`([a-z]+(?:_[a-z]+)+)`").matcher(text);
    java.util.List<String> named = new java.util.ArrayList<>();
    while (m.find()) {
      named.add(m.group(1));
    }
    named.removeAll(java.util.List.of("request_id", "base_version"));

    assertThat(named).isNotEmpty();
    for (String name : named) {
      assertThat(registry).as(name).contains("\"name\": \"" + name + "\"");
    }
  }

  @Test
  void 머리와_본문을_가르고_줄끝이_달라도_같다() {
    AgentInstructions a = AgentInstructions.parse("---\nversion: 4\n---\n본문 한 줄\n");
    AgentInstructions b = AgentInstructions.parse("---\r\nversion: 4\r\n---\r\n본문 한 줄\r\n");

    assertThat(a).isEqualTo(new AgentInstructions(4, "본문 한 줄"));
    assertThat(b).isEqualTo(a);
  }

  @Test
  void 머리가_없거나_판이_없거나_본문이_비면_멈춘다() {
    assertThatThrownBy(() -> AgentInstructions.parse("본문만"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> AgentInstructions.parse("---\ntitle: x\n---\n본문"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> AgentInstructions.parse("---\nversion: 셋\n---\n본문"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> AgentInstructions.parse("---\nversion: 1\n---\n  \n"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> AgentInstructions.parse("---\nversion: 1\n본문"))
        .isInstanceOf(IllegalStateException.class);
  }
}
