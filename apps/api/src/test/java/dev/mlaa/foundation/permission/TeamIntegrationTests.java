package dev.mlaa.foundation.permission;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/** 팀 목록 · 만들기 · 고치기, 팀 소속 넣기 · 빼기 — 팀은 권한을 갖지 않고 소속은 이력으로 남는다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class TeamIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
  }

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  private String team(Cookie owner, String body) throws Exception {
    return flows
        .body(
            mvc.perform(flows.write("/api/v1/org/teams", body, owner))
                .andExpect(responseSchema("post", "/api/v1/org/teams", 201)))
        .path("id")
        .asString();
  }

  private String member(Cookie owner, String name, String email) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/org/members",
                        "{\"name\":\"" + name + "\",\"email\":\"" + email + "\"}",
                        owner))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  @Test
  void 팀을_만들고_이름과_상위_팀을_고치되_이름이_겹치거나_순환하면_거부한다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "팀 조직");
    String design = team(owner, "{\"name\":\"설계팀\"}");
    String data = team(owner, "{\"name\":\"데이터팀\",\"parent_id\":\"" + design + "\"}");

    mvc.perform(flows.write("/api/v1/org/teams", "{\"name\":\" 설계팀 \"}", owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.code").doesNotExist());
    mvc.perform(
            flows.write(
                "/api/v1/org/teams",
                "{\"name\":\"없는 상위\",\"parent_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.write("/api/v1/org/teams", "{\"name\":\"\"}", owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));

    // 순환 금지: 자기 자신 · 자기 아래 팀은 상위 팀이 될 수 없다
    mvc.perform(
            flows.put(
                "/api/v1/org/teams/" + design,
                "{\"name\":\"설계팀\",\"parent_id\":\"" + data + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.put(
                "/api/v1/org/teams/" + design,
                "{\"name\":\"설계팀\",\"parent_id\":\"" + design + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(flows.put("/api/v1/org/teams/" + data, "{\"name\":\"설계팀\"}", owner))
        .andExpect(status().isUnprocessableContent());

    // 이름 바꾸기 · 보내지 않은 상위 팀은 「없음」
    mvc.perform(flows.put("/api/v1/org/teams/" + data, "{\"name\":\"데이터 설계팀\"}", owner))
        .andExpect(responseSchema("put", "/api/v1/org/teams/{team_id}", 200))
        .andExpect(jsonPath("$.id").value(data));
    JsonNode one =
        flows.body(
            mvc.perform(get("/api/v1/org/teams?team_id=" + data).cookie(owner))
                .andExpect(responseSchema("/api/v1/org/teams")));
    assertThat(one.path("total").asInt()).isEqualTo(1);
    assertThat(one.path("items").get(0).path("name").asString()).isEqualTo("데이터 설계팀");
    assertThat(one.path("items").get(0).has("parent_id")).isFalse();
    assertThat(count("select ver from mlaa.team where name = '데이터 설계팀'")).isEqualTo(2);

    mvc.perform(get("/api/v1/org/teams?q=데이터").cookie(owner))
        .andExpect(jsonPath("$.total").value(1));
    // 정렬 방향을 서버가 처리한다(한글의 앞뒤는 DB 정렬 규칙을 따른다)
    JsonNode ascending = flows.body(mvc.perform(get("/api/v1/org/teams?sort=name").cookie(owner)));
    JsonNode descending =
        flows.body(mvc.perform(get("/api/v1/org/teams?sort=-name").cookie(owner)));
    assertThat(descending.path("items").get(0).path("name").asString())
        .isEqualTo(ascending.path("items").get(1).path("name").asString());
    assertThat(descending.path("items").get(1).path("name").asString())
        .isEqualTo(ascending.path("items").get(0).path("name").asString());
    mvc.perform(get("/api/v1/org/teams?group=name").cookie(owner))
        .andExpect(status().isUnprocessableContent());

    // 다른 조직의 팀은 0줄 · 고치기 404
    Cookie other = flows.ownerSession("other@example.test", "다른 조직");
    mvc.perform(get("/api/v1/org/teams?team_id=" + design).cookie(other))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(flows.put("/api/v1/org/teams/" + design, "{\"name\":\"빼앗기\"}", other))
        .andExpect(status().isNotFound());
    // 다른 조직은 같은 이름을 쓸 수 있다
    team(other, "{\"name\":\"설계팀\"}");

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TEAM-WRITE'"
                    + " and decision = '허용' and target_id in ('"
                    + design
                    + "', '"
                    + data
                    + "')"))
        .isEqualTo(3);
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TEAM-WRITE'"
                    + " and decision = '거부' and reason = '볼_권한_없음' and target_id = '"
                    + design
                    + "'"))
        .isEqualTo(1);
  }

  @Test
  void 구성원을_팀에_넣고_빼면_줄이_이력으로_남고_권한은_바뀌지_않는다() throws Exception {
    Cookie owner = flows.ownerSession("owner2@example.test", "소속 조직");
    String team = team(owner, "{\"name\":\"시험팀\"}");
    String member = member(owner, "윤시험", "tester@example.test");
    long authVersion = count("select auth_ver from mlaa.organization");

    String membership =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/teams/" + team + "/memberships",
                            "{\"member_id\":\"" + member + "\"}",
                            owner))
                    .andExpect(
                        responseSchema("post", "/api/v1/org/teams/{team_id}/memberships", 201)))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + team + "/memberships",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + team + "/memberships",
                "{\"member_id\":\"" + UUID.randomUUID() + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + UUID.randomUUID() + "/memberships",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isNotFound());

    mvc.perform(get("/api/v1/org/teams").cookie(owner))
        .andExpect(responseSchema("/api/v1/org/teams"))
        .andExpect(jsonPath("$.items[0].memberships[0].member_name").value("윤시험"))
        .andExpect(jsonPath("$.items[0].memberships[0].team_name").value("시험팀"));

    mvc.perform(flows.write("/api/v1/org/team-memberships/" + membership + "/leave", "{}", owner))
        .andExpect(
            responseSchema("post", "/api/v1/org/team-memberships/{membership_id}/leave", 200))
        .andExpect(jsonPath("$.id").value(membership));
    mvc.perform(flows.write("/api/v1/org/team-memberships/" + membership + "/leave", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(
            flows.write(
                "/api/v1/org/team-memberships/" + UUID.randomUUID() + "/leave", "{}", owner))
        .andExpect(status().isNotFound());

    // 뺀 줄은 기본 목록에 없고 이력 보기에 남는다 · 다시 넣으면 새 줄
    mvc.perform(get("/api/v1/org/teams").cookie(owner))
        .andExpect(jsonPath("$.items[0].memberships.length()").value(0));
    mvc.perform(get("/api/v1/org/teams?include_left=true").cookie(owner))
        .andExpect(jsonPath("$.items[0].memberships.length()").value(1))
        .andExpect(jsonPath("$.items[0].memberships[0].left_at").isString());
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + team + "/memberships",
                "{\"member_id\":\"" + member + "\"}",
                owner))
        .andExpect(status().isCreated());
    assertThat(count("select count(*) from mlaa.team_membership")).isEqualTo(2);
    assertThat(count("select auth_ver from mlaa.organization")).isEqualTo(authVersion);

    // 팀 쓰기 권한이 없으면 403 — 조직 구성원 역할은 팀 목록도 보지 못한다
    Cookie viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/org/teams").cookie(viewer)).andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/teams", "{\"name\":\"몰래\"}", viewer))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    mvc.perform(flows.write("/api/v1/org/team-memberships/" + membership + "/leave", "{}", viewer))
        .andExpect(status().isForbidden());

    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TEAM-WRITE'"
                    + " and decision = '허용'"))
        .isEqualTo(4); // 팀 만들기 · 넣기 · 빼기 · 다시 넣기
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TEAM-WRITE'"
                    + " and decision = '거부' and reason = '행위_권한_없음'"))
        .isEqualTo(2);

    // 감사 목록: 팀 · 소속 대상의 감사도 조직 사건으로 보이고, 찾기 · 정렬을 서버가 처리한다
    mvc.perform(get("/api/v1/audit-logs?q=P-TEAM-WRITE&sort=-at").cookie(owner))
        .andExpect(responseSchema("/api/v1/audit-logs"))
        // 허용 4 + 거부 5(있는 대상 · 대상 없음). 없는 ID를 겨눈 거부 둘은 조직 사건으로 승격하지 않는다
        .andExpect(jsonPath("$.total").value(9))
        .andExpect(jsonPath("$.items[0].decision").value("거부"));
    mvc.perform(get("/api/v1/audit-logs?q=P-TEAM-WRITE&sort=decision,at").cookie(owner))
        .andExpect(jsonPath("$.items[0].decision").value("거부"))
        .andExpect(jsonPath("$.items[5].decision").value("허용"));
    mvc.perform(get("/api/v1/audit-logs?filter=decision:eq:허용").cookie(owner))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void 구성원이_없는_팀만_보관하고_보관한_팀에는_넣지_못하며_지난_소속은_남는다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "보관 조직");
    String empty = team(owner, "{\"name\":\"빈 팀\"}");
    String full = team(owner, "{\"name\":\"찬 팀\"}");
    String person = member(owner, "김소속", "member@example.test");
    String joined =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/org/teams/" + full + "/memberships",
                            "{\"member_id\":\"" + person + "\"}",
                            owner))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String archive = "/api/v1/org/teams/{team_id}/archive";

    // 지금 소속이 있으면 보관하지 못한다
    mvc.perform(flows.write("/api/v1/org/teams/" + full + "/archive", "{}", owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"));
    // 권한이 없으면 403 · 없는 팀은 404
    Cookie viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(flows.write("/api/v1/org/teams/" + empty + "/archive", "{}", viewer))
        .andExpect(status().isForbidden());
    mvc.perform(flows.write("/api/v1/org/teams/" + UUID.randomUUID() + "/archive", "{}", owner))
        .andExpect(status().isNotFound());

    mvc.perform(flows.write("/api/v1/org/teams/" + empty + "/archive", "{}", owner))
        .andExpect(responseSchema("post", archive, 200))
        .andExpect(jsonPath("$.id").value(empty));
    mvc.perform(flows.write("/api/v1/org/teams/" + empty + "/archive", "{}", owner))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.team where archived_at is not null")).isEqualTo(1);

    // 보관한 팀은 목록에서 빠지고 보관 포함으로 보인다 · 새 소속을 넣지 못한다
    mvc.perform(get("/api/v1/org/teams").cookie(owner)).andExpect(jsonPath("$.total").value(1));
    mvc.perform(get("/api/v1/org/teams?include_archived=true&team_id=" + empty).cookie(owner))
        .andExpect(jsonPath("$.items[0].archived_at").isString());
    mvc.perform(
            flows.write(
                "/api/v1/org/teams/" + empty + "/memberships",
                "{\"member_id\":\"" + person + "\"}",
                owner))
        .andExpect(status().isUnprocessableContent());

    // 구성원을 빼면 보관할 수 있고, 지난 소속 이력은 그대로 보인다
    mvc.perform(flows.write("/api/v1/org/team-memberships/" + joined + "/leave", "{}", owner))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/teams/" + full + "/archive", "{}", owner))
        .andExpect(status().isOk());
    mvc.perform(
            get("/api/v1/org/teams?include_archived=true&include_left=true&team_id=" + full)
                .cookie(owner))
        .andExpect(jsonPath("$.items[0].memberships[0].id").value(joined))
        .andExpect(jsonPath("$.items[0].memberships[0].left_at").isString());
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TEAM-WRITE'"
                    + " and decision = '허용' and target_id in ('"
                    + empty
                    + "', '"
                    + full
                    + "')"))
        .isEqualTo(4);
  }

  @Test
  void 보관하지_않은_하위_팀이_있으면_보관하지_못한다() throws Exception {
    Cookie owner = flows.ownerSession("owner@example.test", "하위 조직");
    String parent = team(owner, "{\"name\":\"상위 팀\"}");
    String child = team(owner, "{\"name\":\"하위 팀\",\"parent_id\":\"" + parent + "\"}");

    mvc.perform(flows.write("/api/v1/org/teams/" + parent + "/archive", "{}", owner))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/value_check_failed"))
        .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("하위 팀")));
    assertThat(count("select count(*) from mlaa.team where archived_at is not null")).isZero();

    // 하위 팀을 먼저 보관하면 상위 팀도 보관된다
    mvc.perform(flows.write("/api/v1/org/teams/" + child + "/archive", "{}", owner))
        .andExpect(status().isOk());
    mvc.perform(flows.write("/api/v1/org/teams/" + parent + "/archive", "{}", owner))
        .andExpect(status().isOk());
  }
}
