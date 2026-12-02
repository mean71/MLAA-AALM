package dev.mlaa.foundation.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.global.testing.DbAccounts;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 로그인 전 화면이 가장 먼저 부르는 것 — 위조 방지 쿠키, 가입 문, 고지 문서. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(LocalContainers.class)
class PublicSignupIntegrationTests {

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;

  /** 운영 제어와 고지 문서는 앱 계정이 바꾸지 못한다 — 씨앗은 관리자 계정으로 넣는다 */
  private void seed(String sql) throws SQLException {
    try (Connection admin = DbAccounts.connectAsAdmin(postgres);
        Statement statement = admin.createStatement()) {
      statement.execute(sql);
    }
  }

  @BeforeEach
  void clean() throws SQLException {
    seed(
        """
        delete from mlaa.service_control_current;
        delete from mlaa.outside_event;
        delete from mlaa.legal_notice_version;
        """);
  }

  private void gate(String value) throws SQLException {
    seed(
        """
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values ('00000000-0000-7000-8000-000000000001', '운영 제어 바꿈', now(), '가입 문', '%s');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        values ('가입 문', '%s', '00000000-0000-7000-8000-000000000001', now());
        """
            .formatted(value, value));
    if (value.equals("열림")) {
      Seeds.publicApproval(postgres);
    }
  }

  @Test
  void 쿠키_없는_첫_조회에_위조_방지_쿠키를_내려_주고_세션은_만들지_않는다() throws Exception {
    MockHttpServletResponse response =
        mvc.perform(get("/api/v1/public/signup-gate"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse();

    Cookie cookie = response.getCookie("XSRF-TOKEN");
    assertThat(cookie).isNotNull();
    assertThat(cookie.getValue()).isNotBlank();
    assertThat(cookie.getPath()).isEqualTo("/");
    assertThat(cookie.isHttpOnly()).isFalse();
    assertThat(cookie.getAttribute("SameSite")).isEqualTo("Lax");
    assertThat(response.getCookie("JSESSIONID")).isNull();
  }

  @Test
  void 쿠키를_이미_가진_조회에는_다시_내려_주지_않는다() throws Exception {
    Cookie cookie =
        mvc.perform(get("/api/v1/public/signup-gate"))
            .andReturn()
            .getResponse()
            .getCookie("XSRF-TOKEN");
    assertThat(cookie).isNotNull();

    MockHttpServletResponse second =
        mvc.perform(get("/api/v1/public/signup-gate").cookie(cookie)).andReturn().getResponse();

    assertThat(second.getCookie("XSRF-TOKEN")).isNull();
  }

  @Test
  void 받은_쿠키_값을_머리로_되돌리지_않은_쓰기는_403_문제_응답() throws Exception {
    Cookie cookie =
        mvc.perform(get("/api/v1/public/signup-gate"))
            .andReturn()
            .getResponse()
            .getCookie("XSRF-TOKEN");
    assertThat(cookie).isNotNull();

    mvc.perform(post("/api/v1/public/nothing").cookie(cookie))
        .andExpect(status().isForbidden())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    mvc.perform(post("/api/v1/public/nothing").cookie(cookie).header("X-XSRF-TOKEN", ""))
        .andExpect(status().isForbidden());
    mvc.perform(post("/api/v1/public/nothing").cookie(cookie).header("X-XSRF-TOKEN", "wrong"))
        .andExpect(status().isForbidden());
    // 값을 그대로 되돌리면 위조 방지는 지나간다(없는 경로라 404)
    mvc.perform(
            post("/api/v1/public/nothing").cookie(cookie).header("X-XSRF-TOKEN", cookie.getValue()))
        .andExpect(status().isNotFound());
  }

  @Test
  void 가입_문_값이_없으면_닫힘() throws Exception {
    mvc.perform(get("/api/v1/public/signup-gate"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.gate").value("닫힘"))
        .andExpect(jsonPath("$.notice").doesNotExist());
  }

  @Test
  void 가입_문은_운영_제어의_지금_값을_따른다() throws Exception {
    gate("초대만");

    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("초대만"));
  }

  @Test
  void 열림이어도_공개_승인_기록이_없으면_초대만() throws Exception {
    seed(
        """
        insert into mlaa.outside_event (id, kind, at, ctrl, ctrl_value)
        values ('00000000-0000-7000-8000-000000000003', '운영 제어 바꿈', now(), '가입 문', '열림');
        insert into mlaa.service_control_current (ctrl, ctrl_value, changed_event_id, changed_at)
        values ('가입 문', '열림', '00000000-0000-7000-8000-000000000003', now());
        """);

    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("초대만"));

    Seeds.publicApproval(postgres);
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("열림"));
  }

  @Test
  void 열림이어도_오늘_가입_상한에_닿았으면_초대만() throws Exception {
    gate("열림");
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("열림"));

    seed(
        """
        insert into mlaa.outside_event (id, kind, at)
        values ('00000000-0000-7000-8000-000000000002', '가입 상한 닿음', now());
        """);

    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("초대만"));
  }

  @Test
  void 고지_문서는_지금_시행_중인_버전과_이력을_준다() throws Exception {
    seed(
        """
        insert into mlaa.legal_notice_version (kind, ver, body, effective_at, summary, reconsent, posted_at)
        values ('이용약관', 1, '첫 약관', now() - interval '30 days', null, false, now() - interval '40 days'),
               ('이용약관', 2, '고친 약관', now() - interval '1 day', '환불 줄 고침', true, now() - interval '8 days'),
               ('이용약관', 3, '다음 약관', now() + interval '7 days', '미리 알림', true, now());
        """);

    mvc.perform(get("/api/v1/public/legal-documents").param("kind", "이용약관"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.kind").value("이용약관"))
        .andExpect(jsonPath("$.version").value(2))
        .andExpect(jsonPath("$.body").value("고친 약관"))
        .andExpect(jsonPath("$.effective_at").isString())
        .andExpect(jsonPath("$.history.length()").value(3))
        .andExpect(jsonPath("$.history[0].version").value(3))
        .andExpect(jsonPath("$.history[1].summary").value("환불 줄 고침"))
        .andExpect(jsonPath("$.history[2].summary").doesNotExist());
    mvc.perform(get("/api/v1/public/legal-documents").param("kind", "이용약관").param("version", "1"))
        .andExpect(jsonPath("$.body").value("첫 약관"));
  }

  @Test
  void 없는_고지_문서는_404이고_종류가_아니면_422() throws Exception {
    mvc.perform(get("/api/v1/public/legal-documents").param("kind", "개인정보 처리방침"))
        .andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    mvc.perform(get("/api/v1/public/legal-documents").param("kind", "아무거나"))
        .andExpect(status().isUnprocessableContent());
  }
}
