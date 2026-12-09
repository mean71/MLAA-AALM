package dev.mlaa.reporting.docs;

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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 프로젝트 전체 내보내기의 상한 — 넘으면 한 바이트도 내보내지 않고 까닭과 함께 거절한다. */
@SpringBootTest(properties = "mlaa.export.max-rows=3")
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ProjectExportLimitIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  @Test
  void 줄_수가_상한을_넘으면_422로_거절하고_본문을_쓰지_않는다() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    PasskeyFlows flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    Cookie admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    String project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"큰 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String area = flows.functionArea(admin, project);
    for (int i = 0; i < 4; i++) {
      mvc.perform(
              flows.write(
                  "/api/v1/projects/" + project + "/records",
                  "{\"kind\":\"요구\",\"title\":\"요구 %d\",\"field_values\":{\"req.class\":\"기능\",\"req.status\":\"후보\",\"req.group\":\"%s\",\"req.order\":1,\"rqa.area\":[],\"aci_lines\":[]}}"
                      .formatted(i, area),
                  admin))
          .andExpect(status().isCreated());
    }
    var result =
        mvc.perform(get("/api/v1/projects/" + project + "/export").cookie(admin))
            .andExpect(status().isUnprocessableContent())
            .andExpect(
                jsonPath("$.type").value(org.hamcrest.Matchers.endsWith("/value_check_failed")))
            .andReturn()
            .getResponse();
    assertThat(result.getContentAsString()).contains("3건을 넘습니다").doesNotContain("format_version");
    assertThat(result.getHeader("Content-Disposition")).isNull();
    // 상한 초과로 거절된 요청은 감사 허용 줄을 남기지 않는다
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where action_id = 'P-REVIEW-EXPORT'"
                    + " and decision = '허용'"))
        .isZero();
  }
}
