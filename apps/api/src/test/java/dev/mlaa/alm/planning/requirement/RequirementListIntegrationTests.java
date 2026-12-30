package dev.mlaa.alm.planning.requirement;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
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
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** 요구 목록의 계산 칸 · 적용 분야 · 드라이버 지정 · 상위 · 담당 · 찾은 곳. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class RequirementListIntegrationTests {

  private static final String LIST = "/api/v1/projects/{project_id}/requirements";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;
  private String project;
  private String area;

  @BeforeEach
  void seed() throws Exception {
    Seeds.reset(postgres);
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    Cookie owner = flows.ownerSession("owner@example.test", "시연 조직");
    admin = flows.workSession(owner, "admin@example.test", Seeds.ORG_ADMIN_ROLE);
    project =
        flows
            .body(
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"목록 시험\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    area = flows.functionArea(admin, project);
  }

  private static String line(String text, String no, String kind, String release, String moscow) {
    return """
    {"aci.text":"%s","aci.line_no":"%s","aci.line_kind":"%s","aci.release":%s,
     "aci.moscow":"%s","aci.cleanup":"정리됨","verify_methods":[]}
    """
        .formatted(text, no, kind, release, moscow);
  }

  private ResultActions create(String title, String extra, String lines) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            """
            {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
             "req.group":"%s","req.order":1%s,"aci_lines":[%s]}}
            """
                .formatted(title, area, extra, lines),
            admin));
  }

  private String requirement(String title, String extra, String lines) throws Exception {
    return flows
        .body(create(title, extra, lines).andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions list(String query) throws Exception {
    return mvc.perform(get("/api/v1/projects/" + project + "/requirements" + query).cookie(admin));
  }

  @Test
  void 분야와_드라이버는_생략하면_빈_목록과_아니오이고_고칠_때_드라이버_생략은_앞_값을_지킨다() throws Exception {
    String id = requirement("분야 없음", "", "");
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.field_values['req.driver']").value(false))
        .andExpect(jsonPath("$.field_values['rqa.area']").isEmpty());

    // 참 · 거짓이 아닌 값은 거부
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":1,"field_values":{"req.class":"기능","req.status":"후보","req.driver":"예",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"))
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/req.driver"));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":1,"field_values":{"req.class":"기능","req.status":"후보","req.driver":true,
                 "rqa.area":["보안"],"req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.field_values['req.driver']").value(true))
        .andExpect(jsonPath("$.field_values['rqa.area'][0]").value("보안"));

    // 생략하면 앞 버전의 참이 그대로
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":2,"field_values":{"req.class":"비기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(3))
        .andExpect(jsonPath("$.field_values['req.class']").value("비기능"))
        .andExpect(jsonPath("$.field_values['req.driver']").value(true));

    // 앞 버전에 값이 없으면(칸이 생기기 전 버전) 생략해도 없는 채 — 아니오로 바뀌지 않는다
    Seeds.run(
        postgres,
        """
        ALTER TABLE mlaa.record_version DISABLE TRIGGER tg_record_version__guard;
        UPDATE mlaa.record_version SET field_values = field_values - 'req.driver'
         WHERE rec_id = '%s' AND ver = 3;
        ALTER TABLE mlaa.record_version ENABLE TRIGGER tg_record_version__guard;
        """
            .formatted(id));
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":3,"field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(area),
                admin))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/records/" + id).cookie(admin))
        .andExpect(jsonPath("$.version").value(4))
        .andExpect(jsonPath("$.field_values['req.driver']").doesNotExist());

    // 분야가 겹치거나 모르는 값이면 거부
    create("겹친 분야", ",\"rqa.area\":[\"보안\",\"보안\"]", "")
        .andExpect(status().isUnprocessableContent());
    create("모르는 분야", ",\"rqa.area\":[\"비용\"]", "").andExpect(status().isUnprocessableContent());
  }

  @Test
  void 목록은_우선순위_상위_담당_찾은_곳을_내고_분야와_상위로_거른다() throws Exception {
    String security =
        requirement(
            "비밀번호 없이 로그인",
            ",\"rqa.area\":[\"보안\"]",
            line("패스키로 로그인된다", "1-1", "수용 기준", "1", "권장")
                + ","
                + line("비밀 메모", "1-2", "메모", "1", "필수")
                + ","
                + line("다음 판", "1-3", "수용 기준", "2", "필수"));
    String speed =
        requirement(
            "빠른 응답", ",\"rqa.area\":[\"성능\",\"데이터\"]", line("1초 안", "2-1", "수용 기준", "2", "필수"));
    String child = requirement("하위 요구", "", "");
    mvc.perform(
            flows.write(
                "/api/v1/trace-links",
                "{\"from_id\":\"%s\",\"from_ver\":1,\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"상위\"}"
                    .formatted(child, security),
                admin))
        .andExpect(status().isCreated());
    // 기능 영역의 담당 — 요구는 물려받는다
    Seeds.run(
        postgres,
        """
        insert into mlaa.assignment (id, org_id, target_id, member_id)
        select '01900000-0000-7000-8000-0000000000aa', r.org_id, r.id, m.id
          from mlaa.record r, mlaa.member m
         where r.id = '%s' and m.email = 'admin@example.test'
        """
            .formatted(area));

    list("")
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", LIST, 200))
        .andExpect(jsonPath("$.total").value(3))
        // 중요도 = 수용 기준 줄의 가장 높은 값(메모 줄은 세지 않고, 줄의 우선순위는 조건이 아니다), 대상 줄이 없으면 빔
        .andExpect(
            jsonPath("$.items[?(@.id == '" + security + "')].derived['req.moscow']").value("필수"))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + speed + "')].derived['req.moscow']").value("필수"))
        .andExpect(jsonPath("$.items[?(@.id == '" + child + "')].derived['req.moscow']").isEmpty())
        // 다루는 요소 · 결정은 계산하지 않아 빔
        .andExpect(
            jsonPath("$.items[?(@.id == '" + security + "')].derived.driver_has_element").isEmpty())
        .andExpect(jsonPath("$.items[?(@.id == '" + child + "')].parent_id").value(security))
        .andExpect(jsonPath("$.items[?(@.id == '" + security + "')].parent_id").isEmpty())
        .andExpect(jsonPath("$.items[0].direct_assignee").doesNotExist())
        .andExpect(jsonPath("$.items[0].shown_assignee.inherited").value(true))
        .andExpect(jsonPath("$.items[0].shown_assignee.source_record_id").value(area))
        .andExpect(jsonPath("$.items[0].matches").doesNotExist());

    list("?rqa_area=보안").andExpect(jsonPath("$.total").value(1));
    list("?rqa_area=보안&rqa_area=데이터").andExpect(jsonPath("$.total").value(2));
    list("?rqa_area=비용").andExpect(status().isUnprocessableContent());
    list("?parent_id=" + security)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(child));

    // 찾은 곳 — 제목 · 줄 본문(줄 ID)
    list("?q=로그인")
        .andExpect(responseSchema("get", LIST, 200))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].matches[0].field").value("title"))
        .andExpect(jsonPath("$.items[0].matches[1].field").value("aci.text"))
        .andExpect(jsonPath("$.items[0].matches[1].line_id").value(1));
  }

  @Test
  void 분류와_줄_우선순위는_비워_둘_수_있고_미정으로_거른다() throws Exception {
    String first = requirement("이번 릴리스 요구", "", line("첫 줄", "1-1", "수용 기준", "1", "권장"));
    String blank =
        flows
            .body(
                mvc.perform(
                        flows.write(
                            "/api/v1/projects/" + project + "/records",
                            """
                            {"kind":"요구","title":"아직 정하지 않은 요구","field_values":{"req.status":"후보",
                             "req.group":"%s","req.order":2,"aci_lines":[%s]}}
                            """
                                .formatted(area, line("언젠가", "2-1", "수용 기준", "null", "필수")),
                            admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();

    mvc.perform(get("/api/v1/records/" + blank).cookie(admin))
        .andExpect(jsonPath("$.field_values['req.class']").doesNotExist())
        .andExpect(jsonPath("$.field_values.aci_lines[0]['aci.release']").doesNotExist());
    list("?release=1")
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(first));
    list("?release=미정")
        .andExpect(responseSchema("get", LIST, 200))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(blank))
        // 우선순위(구현 차례)가 비어 있는 줄도 중요도 계산에 든다
        .andExpect(jsonPath("$.items[0].derived['req.moscow']").value("필수"));
    list("?class=미정")
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(blank));
    for (String refused : List.of("R1", "0", "01", "나중")) {
      list("?release=" + refused).andExpect(status().isUnprocessableContent());
    }

    for (String refused : List.of("0", "\"R1\"", "1.5")) {
      create("거절", "", line("줄", "1-1", "수용 기준", refused, "필수"))
          .andExpect(status().isUnprocessableContent());
    }
  }

  @Test
  void 기능_영역으로_거르면_지금_버전이_그_영역에_든_요구만_오고_UUID가_아니면_거부한다() throws Exception {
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
    String login = requirement("로그인 화면", "", "");
    String pay = requirement("결제 화면", "", "");
    // 결제 화면은 새 버전에서 결제 영역으로 옮긴다 — 거르기는 지금 버전의 영역을 본다
    mvc.perform(
            flows.put(
                "/api/v1/records/" + pay,
                """
                {"base_version":1,"field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(other),
                admin))
        .andExpect(status().isOk());

    list("?area_id=" + area)
        .andExpect(responseSchema("get", LIST, 200))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(login));
    list("?area_id=" + other)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(pay));
    list("?area_id=" + java.util.UUID.randomUUID()).andExpect(jsonPath("$.total").value(0));
    list("?area_id=영역")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.type").value("https://mlaa.dev/problems/schema_violation"));
  }

  @Test
  void 기능_영역으로_정렬하면_영역_번호_차례로_묶이고_내림이면_거꾸로다() throws Exception {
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
    // 먼저 만든 요구를 뒤 번호 영역으로 옮기고, 뒤에 만든 요구는 앞 번호 영역에 둔다
    String pay = requirement("결제 화면", "", "");
    mvc.perform(
            flows.put(
                "/api/v1/records/" + pay,
                """
                {"base_version":1,"field_values":{"req.class":"기능","req.status":"후보",
                 "req.group":"%s","req.order":1}}
                """
                    .formatted(other),
                admin))
        .andExpect(status().isOk());
    String login = requirement("로그인 화면", "", "");

    list("?sort=no").andExpect(jsonPath("$.items[0].id").value(pay));
    list("?sort=req.group,no")
        .andExpect(responseSchema("get", LIST, 200))
        .andExpect(jsonPath("$.items[0].id").value(login))
        .andExpect(jsonPath("$.items[1].id").value(pay));
    list("?sort=-req.group,no").andExpect(jsonPath("$.items[0].id").value(pay));
    list("?sort=req.class,req.group,no").andExpect(jsonPath("$.items[0].id").value(login));
  }
}
