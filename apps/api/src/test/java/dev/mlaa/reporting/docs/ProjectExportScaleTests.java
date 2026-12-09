package dev.mlaa.reporting.docs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 프로젝트 전체 내보내기의 크기 측정 — 수용 기준 셋이 달린 요구 {@value #COUNT}건을 만들어 건당 바이트와 읽는 속도를 잰다. 상한 값(줄 수)을 정하는 근거다:
 * 상한 = 한 번에 받는 시간이 1분 안쪽이고 파일이 수십 MB 안쪽인 줄 수. 값은 시험이 찍는 한 줄(EXPORT-SCALE)에서 읽는다.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class ProjectExportScaleTests {

  static final int COUNT = 300;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  @Test
  void 건당_바이트와_읽는_속도를_잰다() throws Exception {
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
    String line =
        "{\"client_line_key\":\"%s\",\"aci.text\":\"등록한 패스키로 로그인되고 틀리면 거부되며 거부 사유가 기록된다\",\"aci.line_no\":\"1-%s\","
            + "\"aci.line_kind\":\"수용 기준\",\"aci.release\":\"R1\",\"aci.moscow\":\"필수\","
            + "\"aci.cleanup\":\"정리됨\",\"verify_methods\":[\"시험\"]}";
    for (int i = 0; i < COUNT; i++) {
      String lines =
          line.formatted("a", "1")
              + ","
              + line.formatted("b", "2")
              + ","
              + line.formatted("c", "3");
      mvc.perform(
              flows.write(
                  "/api/v1/projects/" + project + "/records",
                  "{\"kind\":\"요구\",\"title\":\"요구 %d\",\"field_values\":{\"req.class\":\"기능\",\"req.status\":\"후보\",\"req.group\":\"%s\",\"req.order\":%d,\"rqa.area\":[],\"aci_lines\":[%s]}}"
                      .formatted(i, area, i, lines),
                  admin))
          .andExpect(status().isCreated());
    }
    long started = System.nanoTime();
    String text =
        mvc.perform(get("/api/v1/projects/" + project + "/export").cookie(admin))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    long millis = (System.nanoTime() - started) / 1_000_000;
    int bytes = text.getBytes(StandardCharsets.UTF_8).length;
    // 줄 = 요구 COUNT + 기능 영역 1 + 자동 링크 COUNT + 1
    int rows = COUNT + 1 + COUNT + 1;
    System.out.println(
        "EXPORT-SCALE rows="
            + rows
            + " bytes="
            + bytes
            + " bytes_per_row="
            + (bytes / rows)
            + " millis="
            + millis
            + " rows_per_second="
            + (rows * 1000L / Math.max(1, millis)));
    assertThat(bytes).isGreaterThan(0);
    assertThat(millis).isLessThan(60_000);
  }
}
