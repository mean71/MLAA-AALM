package dev.mlaa.alm.design.screen;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.testing.PasskeyFlows;
import jakarta.servlet.http.Cookie;
import org.jspecify.annotations.Nullable;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

/** 화면 · 화면 설계서 기록을 만드는 시험 도우미 */
final class ScreenDesignFixture {

  private final MockMvc mvc;
  private final PasskeyFlows flows;
  private final String project;
  private final Cookie session;

  ScreenDesignFixture(MockMvc mvc, PasskeyFlows flows, String project, Cookie session) {
    this.mvc = mvc;
    this.flows = flows;
    this.project = project;
    this.session = session;
  }

  String screen(String title, @Nullable String parent, @Nullable String kind, int order)
      throws Exception {
    String values =
        "\"scr.path\":\"/x\",\"scr.order\":%d%s%s"
            .formatted(
                order,
                parent == null ? "" : ",\"scr.parent\":\"" + parent + "\"",
                kind == null ? "" : ",\"scr.page_kind\":\"" + kind + "\"");
    return create(
        "{\"kind\":\"화면\",\"title\":\"%s\",\"field_values\":{%s}}".formatted(title, values));
  }

  String design(String screen, String lines) throws Exception {
    return create(
        "{\"kind\":\"화면 설계서\",\"title\":\"설계\",\"field_values\":{\"sds.screen\":\"%s\"%s}}"
            .formatted(screen, lines.isEmpty() ? "" : "," + lines));
  }

  String create(String body) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/projects/" + project + "/records", body, session))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  JsonNode read(String id) throws Exception {
    return flows.body(mvc.perform(get("/api/v1/records/" + id).cookie(session)));
  }

  static String item(String no, String name, String kind, @Nullable String parent) {
    return "{\"sci.no\":\"%s\",\"sci.name\":\"%s\",\"sci.kind\":\"%s\"%s}"
        .formatted(no, name, kind, parent == null ? "" : ",\"sci.parent\":\"" + parent + "\"");
  }

  static String items(String... lines) {
    return "\"sci_lines\":[" + String.join(",", lines) + "]";
  }
}
