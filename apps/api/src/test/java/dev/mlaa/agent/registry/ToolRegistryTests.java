package dev.mlaa.agent.registry;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** 도구 등록표 — 줄마다 행위 · 설명 · 입력 모양이 있고 이름이 겹치지 않는다. */
class ToolRegistryTests {

  @Test
  void 모든_도구에_행위와_설명과_입력_모양이_있다() {
    List<ToolSpec> all = new ToolRegistry().all();
    Set<String> names = new HashSet<>();
    for (ToolSpec spec : all) {
      assertThat(names.add(spec.name())).as("이름 겹침 " + spec.name()).isTrue();
      assertThat(spec.actions()).as(spec.name() + " 행위").isNotEmpty();
      assertThat(spec.description()).as(spec.name() + " 설명").isNotBlank();
      assertThat(spec.input()).as(spec.name() + " 입력").isNotEmpty();
    }
    assertThat(all).hasSize(21);
  }
}
