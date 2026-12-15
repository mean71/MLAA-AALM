package dev.mlaa.reporting.docs;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.webauthn4j.test.client.ClientPlatform;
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

/** 문서 보기(요구사항 정의서)와 감사 보기 — 지금 기록에서 그리고, 볼 수 있는 사람에게만 보인다. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class DocumentAndAuditIntegrationTests {

  private static final String LINE =
      """
      {"client_line_key":"%s","aci.text":"%s","aci.line_no":"%s","aci.line_kind":"수용 기준",
       "aci.release":1,"aci.moscow":"필수","aci.cleanup":"정리됨","verify_methods":["시험"]}
      """;

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private ClientPlatform adminDevice;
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
    adminDevice = flows.lastDevice();
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"문서 프로젝트\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    // 제품 기본 역할에서 승인은 승인자 역할에만 있다 — 만든 사람(프로젝트 관리자)에게 따로 준다
    flows.grantApprover(postgres, admin, project);
    area = flows.functionArea(admin, project);
    first =
        requirement(
            "패스키로 로그인한다",
            LINE.formatted("a", "등록한 패스키로 로그인된다", "1-1")
                + ","
                + LINE.formatted("b", "틀리면 거부된다", "1-2"),
            "[\"보안\",\"데이터\"]");
    second = requirement("로그아웃한다", "", "[]");
  }

  private String requirement(String title, String lines, String domains) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1,"rqa.area":%s,"aci_lines":[%s]}}
                        """
                            .formatted(title, area, domains, lines),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private void approve(String record, int version) throws Exception {
    approve("요구", record, version);
  }

  private void approve(String kind, String record, int version) throws Exception {
    JsonNode opened =
        flows.body(
            mvc.perform(
                    flows.write(
                        "/api/v1/approval-challenges",
                        "{\"target_kind\":\"%s\",\"target_id\":\"%s\",\"target_version\":%d}"
                            .formatted(kind, record, version),
                        admin))
                .andExpect(status().isCreated()));
    mvc.perform(
            flows.write(
                "/api/v1/approvals",
                "{\"challenge_id\":\"%s\",\"credential\":%s}"
                    .formatted(
                        opened.path("id").asString(),
                        flows.assertion(adminDevice, opened.path("public_key"))),
                admin))
        .andExpect(status().isCreated());
  }

  private String document() {
    return "/api/v1/projects/" + project + "/documents/요구사항 정의서";
  }

  @Test
  void 요구사항_정의서는_지금_기록으로_그려지고_승인되지_않은_요구가_있으면_검토본이다() throws Exception {
    mvc.perform(get(document()).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.form").value("요구사항 정의서"))
        .andExpect(jsonPath("$.form_name").value("요구사항 정의서"))
        .andExpect(jsonPath("$.project_name").value("문서 프로젝트"))
        .andExpect(jsonPath("$.generated_at").isString())
        .andExpect(jsonPath("$.review_copy").value(true))
        .andExpect(jsonPath("$.summary['요구 수']").value(2))
        .andExpect(jsonPath("$.summary['승인된 요구 수']").value(0))
        .andExpect(jsonPath("$.summary['수용 기준 수']").value(2))
        // 기능 영역별로 묶이고 묶음마다 요구 수, 묶음 안은 요구 번호 순
        // 요구가 없는 기능 영역(공통)은 절로 넣지 않는다
        .andExpect(jsonPath("$.sections.length()").value(1))
        .andExpect(jsonPath("$.sections[0].id").value(area))
        // 후보 영역은 절 머리에 「후보」
        .andExpect(jsonPath("$.sections[0].title").value("[후보] 로그인 (2)"))
        .andExpect(jsonPath("$.sections[0].kind").value("표"))
        .andExpect(jsonPath("$.sections[0].columns.length()").value(14))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.no").value("REQ-0001"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.title").value("패스키로 로그인한다"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.class").value("기능"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.moscow").value("필수"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.release").value("1"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.criteria").value("2"))
        .andExpect(jsonPath("$.sections[0].rows[0].cells.version").value("1"))
        // 상태는 계산 값 — 승인본이 아니면 후보
        .andExpect(jsonPath("$.sections[0].rows[0].cells.status").value("후보"))
        // 칸마다 그 값이 온 기록 · 버전 · 칸
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].record_id").value(first))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].no").value("REQ-0001"))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].version").value(1))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].approved").value(false))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].path.field").value("title"))
        // 값이 없는 칸은 빈칸과 그 이유
        .andExpect(jsonPath("$.sections[0].rows[0].cells.tasks").value(""))
        .andExpect(jsonPath("$.sections[0].rows[0].empty_reasons.tasks").value("미연결"))
        .andExpect(jsonPath("$.sections[0].rows[1].cells.no").value("REQ-0002"))
        .andExpect(jsonPath("$.sections[0].rows[1].empty_reasons.moscow").value("미정"))
        // 적용 분야 — 고른 차례대로 잇고, 고르지 않았으면 「미정」
        .andExpect(jsonPath("$.sections[0].rows[0].cells.domain").value("보안 · 데이터"))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.domain[0].path.field").value("rqa.area"))
        .andExpect(jsonPath("$.sections[0].rows[1].empty_reasons.domain").value("미정"));

    // 기록을 고치고 다시 열면 고친 값이 보인다 — 따로 저장한 사본이 아니다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + second,
                "{\"base_version\":1,\"title\":\"로그아웃한다(고침)\"}",
                admin))
        .andExpect(status().isOk());
    approve(first, 1);
    mvc.perform(get(document()).cookie(admin))
        .andExpect(jsonPath("$.review_copy").value(true))
        .andExpect(jsonPath("$.summary['승인된 요구 수']").value(1))
        .andExpect(jsonPath("$.sections[0].rows[0].sources.title[0].approved").value(true))
        // 승인된 요구는 저장 값이 후보여도 「승인」으로 보인다 — 승인되지 않은 요구는 그대로 후보
        .andExpect(jsonPath("$.sections[0].rows[0].cells.status").value("승인"))
        .andExpect(jsonPath("$.sections[0].rows[1].cells.status").value("후보"))
        .andExpect(jsonPath("$.sections[0].rows[1].cells.title").value("로그아웃한다(고침)"))
        .andExpect(jsonPath("$.sections[0].rows[1].cells.version").value("2"));

    // 요구가 모두 승인본이어도 후보 영역이 실리면 검토본이다
    approve(second, 2);
    mvc.perform(get(document()).cookie(admin))
        .andExpect(jsonPath("$.review_copy").value(true))
        .andExpect(jsonPath("$.summary['승인된 요구 수']").value(2));
    // 영역까지 승인되면 확정 — 검토본 표지도 후보 표지도 없다
    approve("기록(종류 무관)", area, 1);
    mvc.perform(get(document()).cookie(admin))
        .andExpect(jsonPath("$.review_copy").value(false))
        .andExpect(jsonPath("$.sections[0].title").value("로그인 (2)"));
  }

  @Test
  void 보류_폐기_영역과_그_요구는_문서에_싣지_않는다() throws Exception {
    String held =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            "{\"kind\":\"요구사항 문서\",\"title\":\"알림\",\"field_values\":{\"rg.status\":\"후보\"}}",
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"요구","title":"알림을 보낸다","field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(held),
                admin))
        .andExpect(status().isCreated());
    mvc.perform(get(document()).cookie(admin))
        .andExpect(jsonPath("$.sections.length()").value(2))
        .andExpect(jsonPath("$.summary['요구 수']").value(3));

    for (String state : new String[] {"보류", "폐기"}) {
      int version =
          flows
              .body(mvc.perform(get("/api/v1/records/" + held).cookie(admin)))
              .path("version")
              .asInt();
      mvc.perform(
              flows.put(
                  "/api/v1/records/" + held,
                  "{\"base_version\":%d,\"title\":\"알림\",\"field_values\":{\"rg.status\":\"%s\"}}"
                      .formatted(version, state),
                  admin))
          .andExpect(status().isOk());
      mvc.perform(get(document()).cookie(admin))
          .andExpect(jsonPath("$.sections.length()").value(1))
          .andExpect(jsonPath("$.sections[0].id").value(area))
          .andExpect(jsonPath("$.summary['요구 수']").value(2));
    }
  }

  @Test
  void 문서_보기와_기록의_감사는_그_프로젝트를_볼_수_있는_사람에게만_보인다() throws Exception {
    Cookie member = flows.workSession(owner, "member@example.test", Seeds.MEMBER_ROLE);

    mvc.perform(get(document()).cookie(member)).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/documents/없는 양식").cookie(admin))
        .andExpect(status().isNotFound());
    // 조직 구성원 역할에는 감사 보기(목록 · 상태 · 감사 메타 보기)가 없다
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(member))
        .andExpect(status().isForbidden());

    // 기록 하나의 감사 — 새것부터, 누가 · 무엇을 · 판정
    mvc.perform(
            flows.put(
                "/api/v1/records/" + first, "{\"base_version\":1,\"title\":\"제목을 고침\"}", admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[0].action_id").value("P-REQ"))
        .andExpect(jsonPath("$.items[0].target_id").value(first))
        .andExpect(jsonPath("$.items[0].decision").value("허용"))
        .andExpect(jsonPath("$.items[0].origin").value("웹"))
        .andExpect(jsonPath("$.items[0].acc_id").isString())
        .andExpect(jsonPath("$.items[0].at").isString());

    // 조직의 일과 내용 보기 권한이 있는 프로젝트의 감사가 함께 보인다
    mvc.perform(get("/api/v1/audit-logs").cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[?(@.target_id == '" + first + "')]").isNotEmpty())
        .andExpect(jsonPath("$.items[?(@.action_id == 'P-ACCOUNT-ISSUE')]").isNotEmpty());
    mvc.perform(get("/api/v1/audit-logs").param("size", "1").cookie(owner))
        .andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.size").value(1));
  }

  @Test
  void 감사의_근거는_ID_없이_사람이_읽는_말이다() throws Exception {
    String body =
        mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(admin))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    assertThat(body).contains("」 역할").doesNotContain("할당=", "역할판", "주체=");
  }

  @Test
  void 감사_행위_권한이_없으면_403이고_거부된_시도도_조직의_감사에_남는다() throws Exception {
    Cookie member = flows.workSession(owner, "denied@example.test", Seeds.MEMBER_ROLE);
    Seeds.run(
        postgres,
        "delete from mlaa.role_allowed_action where role_id = '%s'".formatted(Seeds.MEMBER_ROLE));
    mvc.perform(get("/api/v1/audit-logs").cookie(member))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/action_not_permitted"));
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(member))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").cookie(owner))
        .andExpect(status().isOk())
        .andExpect(responseSchema("/api/v1/audit-logs"))
        .andExpect(jsonPath("$.items[?(@.decision == '거부')]").isNotEmpty())
        .andExpect(
            jsonPath("$.items[?(@.decision == '거부')].action_id")
                .value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("P-VIEW-META"))));
  }

  @Test
  void 다른_조직의_문서와_버전은_404이고_감사는_0줄이다() throws Exception {
    Cookie other = flows.ownerSession("other@example.test", "다른 조직");
    JsonNode otherAccount = flows.body(mvc.perform(get("/api/v1/me").cookie(other)));
    mvc.perform(get(document()).cookie(other)).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + first + "/versions").cookie(other))
        .andExpect(status().isNotFound());
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where org_id = '%s' and acc_id = '%s' and target_id = '%s' and decision = '거부'"
                    .formatted(
                        otherAccount.path("org_id").asString(),
                        otherAccount.path("id").asString(),
                        first)))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(other))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get("/api/v1/audit-logs").param("target_kind", "요구").cookie(other))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/audit-logs").cookie(other))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[?(@.target_id == '" + first + "')]").isEmpty());
    // 원래 조직의 성공 감사는 여전히 보인다. 다른 조직의 거부 감사와 섞이지 않는다.
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].decision").value("허용"));
  }

  @Test
  void 미해석_대상의_거부는_보존하되_대상_없는_조직_사건과_섞어_보이지_않는다() throws Exception {
    String unknown = UUID.randomUUID().toString();
    JsonNode account = flows.body(mvc.perform(get("/api/v1/me").cookie(admin)));
    mvc.perform(get("/api/v1/records/" + unknown).cookie(admin)).andExpect(status().isNotFound());
    Seeds.run(
        postgres,
        """
        insert into mlaa.audit_log (id, org_id, acc_id, action_id, origin, at, decision, src_ver)
        values ('%s', '%s', '%s', 'P-ACCOUNT-ISSUE', '웹', now(), '거부', 1)
        """
            .formatted(
                UUID.randomUUID(),
                account.path("org_id").asString(),
                account.path("id").asString()));
    assertThat(
            Seeds.count(
                postgres,
                "select count(*) from mlaa.audit_log where target_id = '"
                    + unknown
                    + "' and decision = '거부'"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/audit-logs").param("target_id", unknown).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(0))
        .andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get("/api/v1/audit-logs").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[?(@.target_id == '" + unknown + "')]").isEmpty())
        .andExpect(
            jsonPath("$.items[?(@.action_id == 'P-ACCOUNT-ISSUE' && @.decision == '거부')]")
                .isNotEmpty());
  }

  @Test
  void 감사는_대상_종류로_거르고_보이지_않는_프로젝트를_목록과_건수에서_뺀다() throws Exception {
    Cookie member = flows.workSession(owner, "reader@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get("/api/v1/audit-logs").param("target_kind", "요구").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(
            jsonPath("$.items[*].target_kind")
                .value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is("요구"))));
    mvc.perform(
            get("/api/v1/audit-logs")
                .param("target_kind", "요구사항 문서")
                .param("target_id", first)
                .cookie(admin))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/audit-logs").param("target_kind", "요구").cookie(member))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").param("page", "2147483647").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items").isEmpty());
  }

  @Test
  void 프로젝트_범위로만_감사_보기를_받은_사람은_자기_프로젝트_감사만_보고_조직_전체와_남의_프로젝트는_못_본다() throws Exception {
    // 프로젝트 만들기가 든 역할의 업무 계정이 만들면 그 계정은 그 프로젝트의 프로젝트 관리자(프로젝트 범위)가 된다
    Cookie pm = flows.workSession(owner, "pm@example.test", Seeds.projectMakerRole(postgres));
    String own =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"자기 프로젝트\"}", pm))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String ownArea = flows.functionArea(pm, own);
    String ownRecord =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + own + "/records",
                            """
                            {"kind":"요구","title":"자기 요구","field_values":{"req.class":"기능",
                             "req.status":"후보","req.group":"%s","req.order":1,"aci_lines":[]}}
                            """
                                .formatted(ownArea),
                            pm))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    // 자기 프로젝트(프로젝트 이력)와 그 안의 기록(기록 감사)은 보인다
    mvc.perform(get("/api/v1/audit-logs").param("target_id", own).cookie(pm))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.items[*].target_id")
                .value(org.hamcrest.Matchers.everyItem(org.hamcrest.Matchers.is(own))));
    mvc.perform(get("/api/v1/audit-logs").param("target_id", ownRecord).cookie(pm))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].action_id").value("P-REQ"))
        .andExpect(responseSchema("/api/v1/audit-logs"));

    // 남의 프로젝트와 그 안의 기록, 조직 전체 감사는 403
    mvc.perform(get("/api/v1/audit-logs").param("target_id", project).cookie(pm))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").param("target_id", first).cookie(pm))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").cookie(pm)).andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/audit-logs").param("target_kind", "요구").cookie(pm))
        .andExpect(status().isForbidden());

    // 조직 범위 권한자는 그대로 조직 전체에서 둘 다 본다
    mvc.perform(get("/api/v1/audit-logs").param("target_id", ownRecord).cookie(owner))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1));
  }

  @Test
  void 버전_이력은_최신_순이고_문서와_감사와_함께_계약의_응답_모양을_지킨다() throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + first, "{\"base_version\":1,\"title\":\"고친 제목\"}", admin))
        .andExpect(status().isOk());
    approve(first, 2);
    String versions = "/api/v1/records/" + first + "/versions";
    mvc.perform(get(versions).cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[0].ver").value(2))
        .andExpect(jsonPath("$.items[0].approved").value(true))
        .andExpect(jsonPath("$.items[0].archived").value(false))
        .andExpect(jsonPath("$.items[1].ver").value(1))
        .andExpect(jsonPath("$.items[1].approved").value(false));
    Cookie member = flows.workSession(owner, "hidden@example.test", Seeds.MEMBER_ROLE);
    mvc.perform(get(versions).cookie(member)).andExpect(status().isNotFound());
    mvc.perform(get(document()).cookie(admin))
        .andExpect(responseSchema("/api/v1/projects/{project_id}/documents/{form}"));
    mvc.perform(get("/api/v1/audit-logs").cookie(admin))
        .andExpect(responseSchema("/api/v1/audit-logs"));
    mvc.perform(get(versions).cookie(admin))
        .andExpect(responseSchema("/api/v1/records/{record_id}/versions"));
  }

  @Test
  void 버전_이력은_저장된_보관_상태를_그대로_보인다() throws Exception {
    Seeds.run(
        postgres,
        """
        insert into mlaa.record_version
          (rec_id, ver, org_id, archived, title, origin, at, def_ver, acc_id, field_values)
        select rec_id, ver + 1, org_id, true, title, origin, clock_timestamp(), def_ver, acc_id, field_values
        from mlaa.record_version where rec_id = '%s' and ver = 1
        """
            .formatted(first));
    mvc.perform(get("/api/v1/records/" + first + "/versions").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].ver").value(2))
        .andExpect(jsonPath("$.items[0].archived").value(true))
        .andExpect(jsonPath("$.items[1].archived").value(false));
  }
}
