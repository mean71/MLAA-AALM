package dev.mlaa.foundation.changerequest;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 추적 링크 — 기록을 ID와 그때의 버전으로 잇고, 끊으면 지우지 않는다. 칸이 가리키는 것도 추적 링크다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class TraceLinkIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private String project;
  private String area;
  private String first;
  private String second;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"추적 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
    first = requirement("첫 요구", area);
    second = requirement("둘째 요구", area);
  }

  private String requirement(String title, String group) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1}}
                        """
                            .formatted(title, group),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  /** 잇기 — 상대의 본 버전은 지금 버전(없는 기록이면 1) */
  private ResultActions link(Cookie session, String from, String to, String kind) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/trace-links",
            ("{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":%d,\"kind\":\"%s\","
                    + "\"reason\":\"함께 본다\"}")
                .formatted(from, to, latest(to), kind),
            session));
  }

  /** 끊기 — 출발 기록의 본 버전은 지금 버전 */
  private ResultActions end(Cookie session, String id) throws Exception {
    long base =
        count(
            "select coalesce((select max(v.ver) from mlaa.trace_link l join mlaa.record_version v"
                + " on v.rec_id = l.from_id where l.id = '"
                + id
                + "'), 1)");
    return mvc.perform(
        flows.write(
            "/api/v1/trace-links/" + id + "/end",
            "{\"base_version\":%d}".formatted(base),
            session));
  }

  private long latest(String record) throws Exception {
    return count(
        "select coalesce((select max(ver) from mlaa.record_version where rec_id = '"
            + record
            + "'), 1)");
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  @Test
  void 이으면_그때의_상대_버전이_남고_상대가_바뀌면_낡은_참조로_보이며_끊어도_지워지지_않는다() throws Exception {
    String id =
        flows
            .body(link(admin, first, second, "관련").andExpect(status().isCreated()))
            .path("id")
            .asString();

    // 사람의 연결과 기능 영역을 가리키는 칸을 함께 조회한다
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/records/{record_id}/trace-links"))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].to_ver").value(1))
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].stale").value(false))
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].record_kind").value("요구"));
    // 상대 쪽에서는 들어오는 링크로 보인다(표시 상대 = 출발 기록, 상대 판 = 출발 판)
    mvc.perform(
            get("/api/v1/records/" + second + "/trace-links")
                .param("direction", "in")
                .cookie(admin))
        .andExpect(responseSchema("/api/v1/records/{record_id}/trace-links"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].from_id").value(first))
        .andExpect(jsonPath("$.items[0].from_ver").value(1))
        .andExpect(jsonPath("$.items[0].stale").value(false))
        .andExpect(jsonPath("$.items[0].to_latest").value(1));
    mvc.perform(get("/api/v1/records/" + second + "/trace-links").cookie(admin))
        .andExpect(jsonPath("$.total").value(1));

    // 같은 연결을 두 번 잇지 못한다
    link(admin, first, second, "관련").andExpect(status().isUnprocessableContent());

    // 상대가 새 버전이 되면 낡은 버전 참조로 보인다(이을 때의 버전은 그대로)
    mvc.perform(
            flows.put(
                "/api/v1/records/" + second, "{\"base_version\":1,\"title\":\"둘째 요구(고침)\"}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].to_ver").value(1))
        .andExpect(jsonPath("$.items[?(@.to_id == '" + second + "')].stale").value(true));

    // 끊으면 지금 목록에서 빠지고, 끊은 것까지 청하면 다시 보인다. 끊은 때는 DB에 남는다
    end(admin, id)
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", "/api/v1/trace-links/{trace_link_id}/end", 200))
        .andExpect(jsonPath("$.id").value(id));
    end(admin, id).andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(
            get("/api/v1/records/" + first + "/trace-links")
                .param("include", "ended")
                .cookie(admin))
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(responseSchema("/api/v1/records/{record_id}/trace-links"));
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where id = '"
                    + id
                    + "' and ended_at is not null"))
        .isEqualTo(1);
    assertThat(count("select count(*) from mlaa.trace_link where id = '" + id + "'")).isEqualTo(1);
    // 끊은 뒤에는 다시 이을 수 있다
    link(admin, first, second, "관련").andExpect(status().isCreated());
  }

  @Test
  void 칸이_가리키는_기록도_추적_링크이고_칸을_고치면_따라_바뀌며_사람이_끊지는_못한다() throws Exception {
    String fieldLink;
    // 목록 계약에 연결 ID가 없으므로 자동 연결을 끊는 시험의 ID는 저장된 씨앗에서 읽는다
    try (Connection connection = DbAccounts.connectAsAdmin(postgres);
        PreparedStatement statement =
            connection.prepareStatement(
                "select id from mlaa.trace_link where from_id = ? and from_field = 'req.group'")) {
      statement.setObject(1, UUID.fromString(first));
      try (ResultSet row = statement.executeQuery()) {
        assertThat(row.next()).isTrue();
        fieldLink = row.getString(1);
      }
    }
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(responseSchema("/api/v1/records/{record_id}/trace-links"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].to_id").value(area))
        .andExpect(jsonPath("$.items[0].record_kind").value("요구사항 문서"));
    // 기능 영역 쪽에서는 그 영역을 쓰는 요구가 들어오는 연결로 보인다
    mvc.perform(
            get("/api/v1/records/" + area + "/trace-links").param("direction", "in").cookie(admin))
        .andExpect(jsonPath("$.total").value(2));
    end(admin, fieldLink).andExpect(status().isUnprocessableContent());

    // 같은 대상을 그대로 둔 새 버전은 연결을 다시 만들지 않는다
    mvc.perform(
            flows.put("/api/v1/records/" + first, "{\"base_version\":1,\"title\":\"제목만\"}", admin))
        .andExpect(status().isOk());
    assertThat(count("select count(*) from mlaa.trace_link where from_id = '" + first + "'"))
        .isEqualTo(1);

    // 다른 기능 영역을 가리키게 고치면 옛 연결은 끊기고 새 연결이 생긴다
    String other =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            "{\"kind\":\"요구사항 문서\",\"title\":\"결제\","
                                + "\"field_values\":{\"rg.status\":\"후보\"}}",
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.put(
                "/api/v1/records/" + first,
                """
                {"base_version":2,"field_values":{"req.class":"기능","req.status":"후보","req.group":"%s",
                 "req.order":1}}
                """
                    .formatted(other),
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].to_id").value(other));
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '"
                    + first
                    + "' and ended_at is not null and from_ver = 1"))
        .isEqualTo(1);
    assertThat(
            count(
                "select count(*) from mlaa.trace_link where from_id = '"
                    + first
                    + "' and ended_at is null and from_ver = 3"))
        .isEqualTo(1);
  }

  @Test
  void 볼_수_없는_기록과는_잇지_못하고_쓰기_권한이_없으면_잇지도_끊지도_못한다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    String id =
        flows
            .body(link(admin, first, second, "근거").andExpect(status().isCreated()))
            .path("id")
            .asString();

    link(member, first, second, "관련").andExpect(status().isNotFound());
    end(member, id).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + first + "/trace-links").cookie(member))
        .andExpect(status().isNotFound());
    link(owner, first, second, "관련").andExpect(status().isForbidden());

    // 자기 자신 · 없는 기록 · 아직 받지 않는 종류
    link(admin, first, first, "관련").andExpect(status().isUnprocessableContent());
    link(admin, first, "00000000-0000-7000-8000-00000000abcd", "관련")
        .andExpect(status().isUnprocessableContent());
    link(admin, first, second, "소유").andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.trace_link where from_field is null")).isEqualTo(1);
  }

  private void edit(String recordId, int baseVersion, String title) throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + recordId,
                """
                {"base_version":%d,"title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(baseVersion, title, area),
                admin))
        .andExpect(status().isOk());
  }

  @Test
  void 상대가_새_버전이_되면_가리키던_기록에_재확인_대상이_하나_열리고_조건으로_좁힌다() throws Exception {
    link(admin, first, second, "관련").andExpect(status().isCreated());
    String list = "/api/v1/projects/" + project + "/recheck-targets";
    mvc.perform(get(list).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0));

    // 상대(둘째 요구)가 새 버전이 되면 첫 요구에 재확인 대상이 생긴다
    edit(second, 1, "둘째 요구 고침");
    mvc.perform(get(list).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/projects/{project_id}/recheck-targets"))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].kind").value("요구"))
        .andExpect(jsonPath("$.items[0].cause_rec_id").value(second))
        .andExpect(jsonPath("$.items[0].cause_ver").value(2))
        .andExpect(jsonPath("$.items[0].target_id").value(first))
        .andExpect(jsonPath("$.items[0].target_ver").value(1))
        .andExpect(jsonPath("$.items[0].via_kind").value("관련"))
        .andExpect(jsonPath("$.items[0].close").doesNotExist());
    // 열린 것이 있으면 다음 버전에서 또 만들지 않는다
    edit(second, 2, "둘째 요구 또 고침");
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(1);
    // 가리키는 쪽이 새 버전이 되는 것은 원인이 아니다
    edit(first, 1, "첫 요구 고침");
    assertThat(count("select count(*) from mlaa.recheck_target")).isEqualTo(1);

    // 조건 — 원인 · 영향 기록 · 해결 유형 · 찾기 · 정렬 · 쪽
    mvc.perform(get(list).param("cause_rec_id", second).cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(get(list).param("cause_rec_id", first).cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get(list).param("target_id", first).cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(get(list).param("close", "갱신함").cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get(list).param("q", "관련").param("sort", "-cause_ver").cookie(admin))
        .andExpect(jsonPath("$.total").value(1));
    mvc.perform(get(list).param("page", "2").param("size", "25").cookie(admin))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.page").value(2))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get(list).param("close", "닫힘").cookie(admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    mvc.perform(get(list).param("sort", "reason").cookie(admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get(list).param("filter", "close:eq:보류").cookie(admin))
        .andExpect(status().isUnprocessableContent());

    // 볼 수 없는 사람 · 다른 조직에는 프로젝트가 없는 것으로 보인다
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get(list).cookie(member)).andExpect(status().isNotFound());
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");
    Cookie strangerWork = flows.workSession(stranger, "worker@example.test", Seeds.ORG_ADMIN_ROLE);
    mvc.perform(get(list).cookie(strangerWork)).andExpect(status().isNotFound());
  }

  @Test
  void 끊은_링크는_재확인_대상을_만들지_않는다() throws Exception {
    String id =
        flows
            .body(link(admin, first, second, "관련").andExpect(status().isCreated()))
            .path("id")
            .asString();
    end(admin, id).andExpect(status().isOk());
    edit(second, 1, "끊은 뒤 고침");
    assertThat(count("select count(*) from mlaa.recheck_target")).isZero();
  }

  @Test
  void 잇기_전용이고_상대_판을_대조하며_끊기는_출발_판을_대조한다() throws Exception {
    JsonNode linked =
        flows.body(
            link(admin, first, second, "관련")
                .andExpect(status().isCreated())
                .andExpect(responseSchema("post", "/api/v1/trace-links", 201)));
    assertThat(linked.path("from_id").asString()).isEqualTo(first);
    assertThat(linked.path("from_ver").asInt()).isEqualTo(1);
    assertThat(linked.path("to_ver").asInt()).isEqualTo(1);
    String id = linked.path("id").asString();
    // 옛 끊기 꼴(id만)은 422 — 끊기는 …/end
    mvc.perform(flows.write("/api/v1/trace-links", "{\"id\":\"" + id + "\"}", admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
    // 상대 판 없이 잇기 · 상대 판이 지금과 다르면 거부
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"kind\":\"근거\"}".formatted(first, second),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/to_ver"));
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":5,\"kind\":\"근거\"}"
                    .formatted(first, second),
                admin))
        .andExpect(status().isConflict());
    // 끊기의 본 버전이 출발 기록의 지금 버전과 다르면 409
    mvc.perform(flows.write("/api/v1/trace-links/" + id + "/end", "{\"base_version\":3}", admin))
        .andExpect(status().isConflict());
    // 들어오는 링크: 출발 기록이 새 판이 되면 그 링크는 낡은 판 참조로 보인다
    edit(first, 1, "첫 요구 새 판");
    mvc.perform(
            get("/api/v1/records/" + second + "/trace-links")
                .param("direction", "in")
                .cookie(admin))
        .andExpect(jsonPath("$.items[0].stale").value(true))
        .andExpect(jsonPath("$.items[0].to_latest").value(2));
    mvc.perform(flows.write("/api/v1/trace-links/" + id + "/end", "{\"base_version\":2}", admin))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where target_id = '"
                    + first
                    + "' and decision = '허용' and action_id = 'P-REQ'"))
        .isGreaterThanOrEqualTo(2);
  }
}
