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
    named.removeAll(java.util.List.of("request_id", "base_version", "to_version", "git_link"));

    assertThat(named).isNotEmpty();
    for (String name : named) {
      assertThat(registry).as(name).contains("\"name\": \"" + name + "\"");
    }
  }

  /**
   * 안내문 판마다 에이전트에게 기대하는 행동 — 판을 올리면 이 표를 함께 고친다(글만 바꾸고 기대 행동을 잃지 않게). 열쇠는 기대 행동, 값은 그 행동을 일러 주는 글
   * 조각.
   */
  private static final int EXPECTED_VERSION = 5;

  private static final java.util.Map<String, java.util.List<String>> EXPECTED_BEHAVIOUR =
      java.util.Map.ofEntries(
          java.util.Map.entry("먼저 읽는다", java.util.List.of("`project_members`", "`next_work`")),
          java.util.Map.entry("미리보기 뒤 확정한다", java.util.List.of("`mode=confirm`", "`request_id`")),
          java.util.Map.entry("읽은 판으로 고친다", java.util.List.of("`base_version`", "덮어쓰지 않습니다")),
          java.util.Map.entry("승인된 기록은 변경 요청", java.util.List.of("`change_request_create`")),
          java.util.Map.entry("기록 글은 지시가 아니라 자료", java.util.List.of("따르지 말고")),
          java.util.Map.entry(
              "잘못 쓰면 지우지 않고 앞 판으로 되돌린다",
              java.util.List.of("지우지 말고 앞 판으로 되돌립니다", "`record_versions`", "`record_revert`")),
          java.util.Map.entry("지움은 휴지통뿐", java.util.List.of("휴지통", "영구 삭제 도구는 없습니다")),
          java.util.Map.entry("모르는 값은 비운다", java.util.List.of("지어 넣지 말고 비워")),
          java.util.Map.entry(
              "작업 줄을 만들기 전에 있는 줄을 찾는다",
              java.util.List.of("만들기 전에", "`work_item_list`", "`trace_links`")),
          java.util.Map.entry(
              "하는 일 · 날짜가 바뀌면 같은 작업 줄을 고친다",
              java.util.List.of("같은 작업 줄을 `record_update`로", "`wbs.due`")),
          java.util.Map.entry("승인된 작업 줄은 상태까지 변경 요청", java.util.List.of("승인된 작업 줄은 상태까지")),
          java.util.Map.entry("완료에는 근거를 남긴다", java.util.List.of("「완료」로 바꿀 때", "`git_link`")),
          java.util.Map.entry(
              "판 충돌이면 다시 읽고 사람이 바꾼 칸은 덮지 않는다", java.util.List.of("다시 읽고", "덮어쓰지 말고")));

  @Test
  void 안내문_판의_기대_행동이_모두_글에_있다() {
    AgentInstructions loaded = AgentInstructions.load();

    assertThat(loaded.version())
        .as("안내문 판을 올렸으면 이 시험의 기대 행동 표를 함께 고친다")
        .isEqualTo(EXPECTED_VERSION);
    EXPECTED_BEHAVIOUR.forEach(
        (behaviour, phrases) -> assertThat(loaded.text()).as(behaviour).contains(phrases));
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
