package dev.mlaa.admin.operator;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * 서비스 관리의 가입 문 — 서비스 관리자 계정 + 범위가 서비스인 역할 할당으로만 읽고 바꾼다. 낮추기는 바로, 올리기(열기 포함)는 본인 패스키 다시 확인과 사유. 다른
 * 계정 종류에는 없는 주소와 같은 답.
 *
 * <p>시험마다 DB를 비우고 설치 명령으로 운영 조직 · 첫 서비스 관리자를 만든 뒤 링크로 첫 접속을 마쳐 로그인한다(가입 문은 기본값 닫힘).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
@TestPropertySource(properties = "mlaa.test.context=service-control")
class ServiceControlIntegrationTests {

  private static final String PATH = "/api/v1/ops/service-controls";
  private static final String ONE = PATH + "/{control}";
  private static final Pattern LINK = Pattern.compile("/activate#(\\S+)");

  @Autowired OperatorBootstrapService bootstrap;
  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie admin;

  @BeforeEach
  void serviceAdmin() throws Exception {
    Seeds.reset(postgres);
    outbox.clear();
    flows =
        new PasskeyFlows(mvc, outbox, auth.allowedOrigins().get(0), sessionProperties.cookieName());
    bootstrap.run(new BootstrapRequest("MLAA 운영", "운영 담당", "ops@example.test", false));
    String code = linkCode();
    flows.verifyEmailForActivation(code);
    admin = flows.login(flows.registerPasskey(code));
  }

  private String linkCode() {
    String body =
        outbox.messages().stream()
            .filter(m -> m.body().contains("/activate#"))
            .reduce((a, b) -> b)
            .orElseThrow()
            .body();
    Matcher matcher = LINK.matcher(body);
    assertThat(matcher.find()).isTrue();
    return matcher.group(1);
  }

  // ---------------------------------------------------------------- 도우미

  private long count(String sql) throws Exception {
    return Seeds.count(postgres, sql);
  }

  /** 승인에 묶일 입력 — 서버와 같은 열쇠(값이 없으면 null) */
  private static Map<String, Object> inputs(
      String control, String base, String value, String reason) {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("control", control);
    inputs.put("base_value", base);
    inputs.put("value", value);
    inputs.put("reason", reason);
    return inputs;
  }

  private String approve(String control, String base, String value, String reason)
      throws Exception {
    return flows.managementApproval(
        admin, "운영 제어", null, null, inputs(control, base, value, reason));
  }

  private ResultActions change(Cookie session, String key, String body) throws Exception {
    return mvc.perform(flows.put(ONE.replace("{control}", key), body, session));
  }

  private static String body(String base, String value, String reason, @Nullable String approval) {
    return "{\"base_value\":\"%s\",\"value\":\"%s\",\"reason\":\"%s\"%s}"
        .formatted(
            base, value, reason, approval == null ? "" : ",\"approval_id\":\"" + approval + "\"");
  }

  // ---------------------------------------------------------------- 판정

  @Test
  void 서비스_관리자는_서비스_범위_할당으로_가입_문을_읽고_내_유효_권한은_서비스_범위다() throws Exception {
    mvc.perform(get(PATH).cookie(admin))
        .andExpect(responseSchema(PATH))
        .andExpect(jsonPath("$.gate.value").value("닫힘"))
        .andExpect(jsonPath("$.gate.effective").value("닫힘"))
        .andExpect(jsonPath("$.signup.limit").value("20"))
        .andExpect(jsonPath("$.code.limit").value("100"))
        .andExpect(jsonPath("$.code.reached_today").value(false))
        .andExpect(jsonPath("$.history.length()").value(3))
        .andExpect(jsonPath("$.gate_checklist").doesNotExist())
        .andExpect(jsonPath("$.public_approval").doesNotExist());

    mvc.perform(get("/api/v1/me/permissions").cookie(admin))
        .andExpect(responseSchema("/api/v1/me/permissions"))
        .andExpect(jsonPath("$.scope_kind").value("서비스"))
        .andExpect(jsonPath("$.actions[?(@ == 'P-OP-SERVICE-CONTROL')]").exists())
        .andExpect(jsonPath("$.actions[?(@ == 'P-VIEW-META')]").doesNotExist());
  }

  @Test
  void 할당을_회수하면_다음_판정부터_막히고_거부가_감사에_남는다() throws Exception {
    mvc.perform(get(PATH).cookie(admin)).andExpect(status().isOk());
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.role_grant_revocation (grant_id, org_id, by_id, basis_grant_id, basis_judged_ver, at)
        select g.id, g.org_id, g.subject_id, g.id, 1, now() from mlaa.role_grant g where g.scope_kind = '서비스';
        """);

    mvc.perform(get(PATH).cookie(admin)).andExpect(status().isForbidden());
    change(admin, "signup-daily-limit", body("20", "10", "내림", null))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/me/permissions").cookie(admin))
        .andExpect(jsonPath("$.scope_kind").value("서비스"))
        .andExpect(jsonPath("$.actions.length()").value(0));
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where decision = '거부'"
                    + " and action_id = 'P-OP-SERVICE-CONTROL'"))
        .isEqualTo(2);
    assertThat(count("select count(*) from mlaa.service_control_current where ctrl_value = '10'"))
        .isZero();
  }

  @Test
  void 조직_소유자에게는_서비스_관리_연산이_없는_주소와_같고_조직_역할에_넣은_서비스_행위로도_열리지_않는다() throws Exception {
    Seeds.signupBase(postgres);
    Seeds.gate(postgres, "열림");
    Cookie owner = flows.ownerSession("owner@example.test", "고객 조직");

    mvc.perform(get(PATH).cookie(owner)).andExpect(status().isNotFound());
    change(owner, "signup-gate", body("열림", "닫힘", "닫기", null)).andExpect(status().isNotFound());

    // 자료를 손으로 넣어 주인 역할에 서비스 관리 행위가 있어도 판정은 서비스 범위 할당만 본다
    Seeds.run(
        postgres,
        """
        set session_replication_role = replica;
        insert into mlaa.role_allowed_action (role_id, ver, action_id, org_id, scope, role_class, act_class)
        values ('00000000-0000-7000-8000-0000000000a1', 1, 'P-OP-SERVICE-CONTROL', null, '서비스', '주인', '서비스');
        """);
    mvc.perform(get("/api/v1/me/permissions").cookie(owner))
        .andExpect(jsonPath("$.scope_kind").value("조직"))
        .andExpect(jsonPath("$.actions[?(@ == 'P-OP-SERVICE-CONTROL')]").doesNotExist());
    mvc.perform(
            flows.write(
                "/api/v1/approval-challenges",
                "{\"target_kind\":\"운영 제어\",\"target_version\":1,\"request_digest\":\""
                    + "0".repeat(64)
                    + "\"}",
                owner))
        .andExpect(status().isForbidden());
    mvc.perform(get(PATH).cookie(owner)).andExpect(status().isNotFound());
    assertThat(count("select ctrl_value from mlaa.service_control_current where ctrl = '하루 가입 상한'"))
        .isEqualTo(1000);
  }

  // ---------------------------------------------------------------- 바꾸기

  @Test
  void 낮추기는_세션으로_바로_되고_올리기는_그_처리에_묶인_패스키_다시_확인을_거친다() throws Exception {
    long events = count("select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'");

    // 가입 문 올리기(닫힘 → 초대만) — 승인 없으면 바꾸지 않는다
    change(admin, "signup-gate", body("닫힘", "초대만", "초대 시험", null))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"))
        .isEqualTo(events);
    String raise = approve("가입 문", "닫힘", "초대만", "초대 시험");
    change(admin, "signup-gate", body("닫힘", "초대만", "초대 시험", raise))
        .andExpect(responseSchema("put", ONE, 200))
        .andExpect(jsonPath("$.public_approval_id").doesNotExist());

    // 가입 문 낮추기(초대만 → 닫힘) — 바로
    change(admin, "signup-gate", body("초대만", "닫힘", "긴급 닫기", null)).andExpect(status().isOk());

    // 하루 가입 상한 내리기 — 바로, 올리기 — 승인
    change(admin, "signup-daily-limit", body("20", "15", "내림", null)).andExpect(status().isOk());
    change(admin, "signup-daily-limit", body("15", "30", "올림", null))
        .andExpect(status().isUnprocessableContent());
    String up = approve("하루 가입 상한", "15", "30", "올림");
    // 승인은 그 입력에 묶인다 — 다른 값으로는 쓰지 못한다
    change(admin, "signup-daily-limit", body("15", "40", "올림", up))
        .andExpect(status().isUnprocessableContent());
    change(admin, "signup-daily-limit", body("15", "30", "올림", up)).andExpect(status().isOk());

    // 인증번호 하루 상한 — 같은 규칙
    change(admin, "code-daily-limit", body("100", "50", "내림", null)).andExpect(status().isOk());
    String codeUp = approve("인증번호 하루 상한", "50", "300", "올림");
    change(admin, "code-daily-limit", body("50", "300", "올림", codeUp)).andExpect(status().isOk());

    mvc.perform(get(PATH).cookie(admin))
        .andExpect(jsonPath("$.gate.value").value("닫힘"))
        .andExpect(jsonPath("$.signup.limit").value("30"))
        .andExpect(jsonPath("$.code.limit").value("300"))
        .andExpect(jsonPath("$.history[0].control").value("인증번호 하루 상한"))
        .andExpect(jsonPath("$.history[0].previous").value("50"))
        .andExpect(jsonPath("$.history[0].value").value("300"))
        .andExpect(jsonPath("$.history[0].reason").value("올림"))
        .andExpect(jsonPath("$.history[0].changed_by").value("운영 담당"));
    // 처리의 감사에 근거 할당과 승인이 남는다(올리기) · 낮추기는 승인 없음
    assertThat(
            count(
                "select count(*) from mlaa.outside_event e join mlaa.role_grant g"
                    + " on e.basis like '할당=' || g.id || ';%' and g.scope_kind = '서비스'"
                    + " where e.kind = '운영 제어 바꿈' and e.op_id = g.subject_id"))
        .isEqualTo(6);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"
                    + " and op_id is not null and basis like '%;승인=없음'"))
        .isEqualTo(3);
  }

  @Test
  void 사건과_지금_값은_한_처리이고_그_사이_다른_바꿈이_있으면_409로_아무것도_바꾸지_않는다() throws Exception {
    change(admin, "signup-daily-limit", body("20", "12", "내림", null)).andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.service_control_current c join mlaa.outside_event e"
                    + " on e.id = c.changed_event_id where c.ctrl = '하루 가입 상한'"
                    + " and e.ctrl_value = c.ctrl_value and e.ctrl_prev = '20' and e.op_id is not null"))
        .isEqualTo(1);

    long events = count("select count(*) from mlaa.outside_event");
    // 화면이 옛 값(20)을 보고 있다 — 승인은 그 입력대로 받았어도 지금 값과 다르면 바꾸지 않는다
    String stale = approve("하루 가입 상한", "20", "25", "올림");
    change(admin, "signup-daily-limit", body("20", "25", "올림", stale))
        .andExpect(status().isConflict());
    assertThat(count("select count(*) from mlaa.outside_event")).isEqualTo(events);
    assertThat(count("select ctrl_value from mlaa.service_control_current where ctrl = '하루 가입 상한'"))
        .isEqualTo(12);

    // 바뀐 것이 없으면 거부 · 모르는 제어는 없는 주소
    change(admin, "signup-daily-limit", body("12", "12", "그대로", null))
        .andExpect(status().isUnprocessableContent());
    change(admin, "new-invite", body("허용", "중지", "멈춤", null)).andExpect(status().isNotFound());
  }

  @Test
  void 열림은_패스키_다시_확인과_사유만으로_바뀌고_운영_제어_바꿈_한_줄만_남는다() throws Exception {
    long events = count("select count(*) from mlaa.outside_event");
    // 재확인 없이는 바꾸지 않는다
    change(admin, "signup-gate", body("닫힘", "열림", "공개", null))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.outside_event")).isEqualTo(events);

    // 옛 확인 목록 칸을 보내도 서버는 읽지 않는다 — 재확인과 사유만 본다
    String approval = approve("가입 문", "닫힘", "열림", "공개");
    change(
            admin,
            "signup-gate",
            "{\"base_value\":\"닫힘\",\"value\":\"열림\",\"reason\":\"공개\",\"approval_id\":\""
                + approval
                + "\",\"public_approval\":{\"deploy_version\":\"v1\",\"gates\":[]}}")
        .andExpect(responseSchema("put", ONE, 200))
        .andExpect(jsonPath("$.event_id").exists())
        .andExpect(jsonPath("$.public_approval_id").doesNotExist());

    mvc.perform(get(PATH).cookie(admin))
        .andExpect(responseSchema(PATH))
        .andExpect(jsonPath("$.gate.value").value("열림"))
        .andExpect(jsonPath("$.gate.effective").value("열림"))
        .andExpect(jsonPath("$.public_approval").doesNotExist())
        .andExpect(jsonPath("$.history[0].control").value("가입 문"))
        .andExpect(jsonPath("$.history[0].previous").value("닫힘"))
        .andExpect(jsonPath("$.history[0].value").value("열림"))
        .andExpect(jsonPath("$.history[0].reason").value("공개"))
        .andExpect(jsonPath("$.history[0].changed_by").value("운영 담당"));
    assertThat(count("select count(*) from mlaa.outside_event")).isEqualTo(events + 1);
    assertThat(count("select count(*) from mlaa.outside_event where kind = '공개 승인'")).isZero();
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"
                    + " and ctrl_value = '열림' and basis like '%;승인=' || '"
                    + approval
                    + "'"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("열림"));

    // 낮추기는 재확인 없이 바로
    change(admin, "signup-gate", body("열림", "초대만", "초대로 낮춤", null)).andExpect(status().isOk());
  }

  // ---------------------------------------------------------------- 여럿을 한 처리로

  /** 묶음의 한 줄 — 제어 열쇠 · 이전 값 · 새 값 */
  private record Line(String key, String name, String base, String value) {}

  private static final Line GATE_UP = new Line("signup-gate", "가입 문", "닫힘", "초대만");
  private static final Line SIGNUP_UP = new Line("signup-daily-limit", "하루 가입 상한", "20", "30");
  private static final Line CODE_DOWN = new Line("code-daily-limit", "인증번호 하루 상한", "100", "50");

  /** 묶음 승인에 묶일 입력 — 서버와 같은 꼴(줄마다 열쇠 차례, 보낸 차례) */
  private String approveAll(String reason, Line... lines) throws Exception {
    java.util.List<Map<String, Object>> changes = new java.util.ArrayList<>();
    for (Line line : lines) {
      Map<String, Object> one = new java.util.TreeMap<>();
      one.put("control", line.name());
      one.put("base_value", line.base());
      one.put("value", line.value());
      changes.add(one);
    }
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("changes", changes);
    inputs.put("reason", reason);
    return flows.managementApproval(admin, "운영 제어", null, null, inputs);
  }

  private static String bodyAll(String reason, @Nullable String approval, Line... lines) {
    StringBuilder changes = new StringBuilder();
    for (Line line : lines) {
      changes
          .append(changes.isEmpty() ? "" : ",")
          .append(
              "{\"control\":\"%s\",\"base_value\":\"%s\",\"value\":\"%s\"}"
                  .formatted(line.key(), line.base(), line.value()));
    }
    return "{\"changes\":[%s],\"reason\":\"%s\"%s}"
        .formatted(
            changes, reason, approval == null ? "" : ",\"approval_id\":\"" + approval + "\"");
  }

  private ResultActions changeAll(String body) throws Exception {
    return mvc.perform(flows.put(PATH, body, admin));
  }

  private long controlEvents() throws Exception {
    return count("select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'");
  }

  private void expectCurrent(String gate, String signup, String code) throws Exception {
    mvc.perform(get(PATH).cookie(admin))
        .andExpect(jsonPath("$.gate.value").value(gate))
        .andExpect(jsonPath("$.signup.limit").value(signup))
        .andExpect(jsonPath("$.code.limit").value(code));
  }

  @Test
  void 묶음은_재확인_한_번으로_전부_바뀌고_제어마다_사건이_한_줄씩_남는다() throws Exception {
    long events = controlEvents();
    String approval = approveAll("공개 준비", GATE_UP, SIGNUP_UP, CODE_DOWN);
    String body = bodyAll("공개 준비", approval, GATE_UP, SIGNUP_UP, CODE_DOWN);
    org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request =
        flows.put(PATH, body, admin);

    mvc.perform(request)
        .andExpect(responseSchema("put", PATH, 200))
        .andExpect(jsonPath("$.events.length()").value(3))
        .andExpect(jsonPath("$.events[0].control").value("signup-gate"))
        .andExpect(jsonPath("$.events[2].control").value("code-daily-limit"));

    expectCurrent("초대만", "30", "50");
    assertThat(controlEvents()).isEqualTo(events + 3);
    // 올린 두 줄의 사건에는 같은 승인이, 낮춘 줄의 사건에는 승인이 없다
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"
                    + " and reason = '공개 준비' and basis like '%;승인="
                    + approval
                    + "'"))
        .isEqualTo(2);
    assertThat(
            count(
                "select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"
                    + " and reason = '공개 준비' and ctrl = '인증번호 하루 상한' and basis like '%;승인=없음'"))
        .isEqualTo(1);

    // 같은 요청 번호로 다시 보내면 처음 결과 — 사건이 늘지 않는다
    mvc.perform(request)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.events.length()").value(3));
    assertThat(controlEvents()).isEqualTo(events + 3);
    // 쓴 승인은 새 요청으로 다시 쓰지 못한다
    change(admin, "signup-gate", body("초대만", "닫힘", "되돌림", null)).andExpect(status().isOk());
    change(admin, "signup-daily-limit", body("30", "20", "되돌림", null)).andExpect(status().isOk());
    String codeBack = approve("인증번호 하루 상한", "50", "100", "되돌림");
    change(admin, "code-daily-limit", body("50", "100", "되돌림", codeBack))
        .andExpect(status().isOk());
    changeAll(body).andExpect(status().isUnprocessableContent());
    expectCurrent("닫힘", "20", "100");
  }

  @Test
  void 묶음의_한_줄이라도_거부되면_아무것도_바뀌지_않고_승인도_쓰이지_않는다() throws Exception {
    String approval = approveAll("공개 준비", GATE_UP, SIGNUP_UP);
    // 승인받은 뒤 다른 바꿈이 둘째 줄의 값을 바꿨다(20 → 15)
    change(admin, "signup-daily-limit", body("20", "15", "먼저 내림", null)).andExpect(status().isOk());
    long events = controlEvents();

    changeAll(bodyAll("공개 준비", approval, GATE_UP, SIGNUP_UP)).andExpect(status().isConflict());

    // 첫 줄(가입 문)도 바뀌지 않았다 — 반만 바뀌지 않는다
    expectCurrent("닫힘", "15", "100");
    assertThat(controlEvents()).isEqualTo(events);

    // 승인은 쓰이지 않았다 — 값이 돌아오면 같은 승인으로 묶음이 된다
    String back = approve("하루 가입 상한", "15", "20", "되돌림");
    change(admin, "signup-daily-limit", body("15", "20", "되돌림", back)).andExpect(status().isOk());
    changeAll(bodyAll("공개 준비", approval, GATE_UP, SIGNUP_UP)).andExpect(status().isOk());
    expectCurrent("초대만", "30", "100");
  }

  @Test
  void 묶음에_올리는_줄이_있으면_그_묶음에_묶인_승인이_있어야_하고_낮추기만이면_바로_된다() throws Exception {
    long events = controlEvents();
    // 승인 없음
    changeAll(bodyAll("공개 준비", null, GATE_UP, CODE_DOWN))
        .andExpect(status().isUnprocessableContent());
    // 다른 묶음(줄이 하나 적음)에 묶인 승인
    String other = approveAll("공개 준비", GATE_UP);
    changeAll(bodyAll("공개 준비", other, GATE_UP, CODE_DOWN))
        .andExpect(status().isUnprocessableContent());
    // 제어 하나 바꾸기에 묶인 승인
    String single = approve("가입 문", "닫힘", "초대만", "공개 준비");
    changeAll(bodyAll("공개 준비", single, GATE_UP, CODE_DOWN))
        .andExpect(status().isUnprocessableContent());
    // 같은 제어 두 번 · 모르는 제어 · 빈 묶음
    changeAll(bodyAll("내림", null, CODE_DOWN, CODE_DOWN))
        .andExpect(status().isUnprocessableContent());
    changeAll(bodyAll("내림", null, new Line("new-invite", "신규 초대", "허용", "중지")))
        .andExpect(status().isUnprocessableContent());
    changeAll("{\"changes\":[],\"reason\":\"내림\"}").andExpect(status().isUnprocessableContent());
    expectCurrent("닫힘", "20", "100");
    assertThat(controlEvents()).isEqualTo(events);

    // 낮추기만 — 재확인 없이 한 처리로
    Line signupDown = new Line("signup-daily-limit", "하루 가입 상한", "20", "10");
    changeAll(bodyAll("내림", null, signupDown, CODE_DOWN))
        .andExpect(responseSchema("put", PATH, 200))
        .andExpect(jsonPath("$.events.length()").value(2));
    expectCurrent("닫힘", "10", "50");
    assertThat(controlEvents()).isEqualTo(events + 2);
  }
}
