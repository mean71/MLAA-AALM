package dev.mlaa.admin.operator;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.mlaa.admin.operator.domain.BootstrapRequest;
import dev.mlaa.admin.operator.domain.PublicGate;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.global.config.AuthProperties;
import dev.mlaa.global.config.SessionProperties;
import dev.mlaa.global.testing.CapturingMail;
import dev.mlaa.global.testing.LocalContainers;
import dev.mlaa.global.testing.PasskeyFlows;
import dev.mlaa.global.testing.Seeds;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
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
import tools.jackson.databind.json.JsonMapper;

/**
 * 서비스 관리의 가입 문 — 서비스 관리자 계정 + 범위가 서비스인 역할 할당으로만 읽고 바꾼다. 낮추기는 바로, 올리기는 본인 패스키 다시 확인. 열림은 공개 전 관문 확인
 * 목록을 다 채워야 하고 같은 처리로 공개 승인 기록을 남긴다. 다른 계정 종류에는 없는 주소와 같은 답.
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
  private static final JsonMapper JSON = JsonMapper.builder().build();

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
      String control, String base, String value, String reason, @Nullable String gates) {
    Map<String, Object> inputs = new HashMap<>();
    inputs.put("control", control);
    inputs.put("base_value", base);
    inputs.put("value", value);
    inputs.put("reason", reason);
    inputs.put("gates", gates);
    return inputs;
  }

  private String approve(
      String control, String base, String value, String reason, @Nullable String gates)
      throws Exception {
    return flows.managementApproval(
        admin, "운영 제어", null, null, inputs(control, base, value, reason, gates));
  }

  private ResultActions change(Cookie session, String key, String body) throws Exception {
    return mvc.perform(flows.put(ONE.replace("{control}", key), body, session));
  }

  private static String body(
      String base,
      String value,
      String reason,
      @Nullable String approval,
      @Nullable String publicApproval) {
    return "{\"base_value\":\"%s\",\"value\":\"%s\",\"reason\":\"%s\"%s%s}"
        .formatted(
            base,
            value,
            reason,
            approval == null ? "" : ",\"approval_id\":\"" + approval + "\"",
            publicApproval == null ? "" : ",\"public_approval\":" + publicApproval);
  }

  private static String reviewOn() {
    return LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(30).toString();
  }

  /** 관문 줄 — 남용 · 비용 방어만 줄임, 나머지 통과. without에 든 관문은 빼고, reduce에 든 관문은 줄임(넷 칸을 다 적음) */
  private static List<Map<String, String>> gates(
      List<String> without, List<String> reduce, boolean owner) {
    List<Map<String, String>> rows = new ArrayList<>();
    for (PublicGate gate : PublicGate.values()) {
      if (without.contains(gate.key())) {
        continue;
      }
      Map<String, String> row = new TreeMap<>();
      row.put("gate", gate.key());
      if (reduce.contains(gate.key())) {
        row.put("result", "줄임");
        row.put("done", "실제 요청으로 상한만 확인");
        row.put("risk", "동시 요청에서 상한을 넘을 수 있음");
        if (owner) {
          row.put("owner", "운영 담당");
        }
        row.put("review_on", reviewOn());
      } else {
        row.put("result", "통과");
      }
      rows.add(row);
    }
    return rows;
  }

  private static String publicApproval(List<Map<String, String>> rows) {
    return "{\"deploy_version\":\"v1.0.0\",\"gates\":" + JSON.writeValueAsString(rows) + "}";
  }

  // ---------------------------------------------------------------- 판정

  @Test
  void 서비스_관리자는_서비스_범위_할당으로_가입_문을_읽고_내_유효_권한은_서비스_범위다() throws Exception {
    mvc.perform(get(PATH).cookie(admin))
        .andExpect(responseSchema(PATH))
        .andExpect(jsonPath("$.gate.value").value("닫힘"))
        .andExpect(jsonPath("$.gate.effective").value("닫힘"))
        .andExpect(jsonPath("$.gate.public_approved").value(false))
        .andExpect(jsonPath("$.signup.limit").value("20"))
        .andExpect(jsonPath("$.code.limit").value("100"))
        .andExpect(jsonPath("$.code.reached_today").value(false))
        .andExpect(jsonPath("$.gate_checklist.length()").value(PublicGate.values().length))
        .andExpect(jsonPath("$.gate_checklist[5].gate").value("legal"))
        .andExpect(jsonPath("$.gate_checklist[5].reducible").value(false))
        .andExpect(jsonPath("$.history.length()").value(3))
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
    change(admin, "signup-daily-limit", body("20", "10", "내림", null, null))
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
    change(owner, "signup-gate", body("열림", "닫힘", "닫기", null, null))
        .andExpect(status().isNotFound());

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
    change(admin, "signup-gate", body("닫힘", "초대만", "초대 시험", null, null))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.outside_event where kind = '운영 제어 바꿈'"))
        .isEqualTo(events);
    String raise = approve("가입 문", "닫힘", "초대만", "초대 시험", null);
    change(admin, "signup-gate", body("닫힘", "초대만", "초대 시험", raise, null))
        .andExpect(responseSchema("put", ONE, 200))
        .andExpect(jsonPath("$.public_approval_id").doesNotExist());

    // 가입 문 낮추기(초대만 → 닫힘) — 바로
    change(admin, "signup-gate", body("초대만", "닫힘", "긴급 닫기", null, null)).andExpect(status().isOk());

    // 하루 가입 상한 내리기 — 바로, 올리기 — 승인
    change(admin, "signup-daily-limit", body("20", "15", "내림", null, null))
        .andExpect(status().isOk());
    change(admin, "signup-daily-limit", body("15", "30", "올림", null, null))
        .andExpect(status().isUnprocessableContent());
    String up = approve("하루 가입 상한", "15", "30", "올림", null);
    // 승인은 그 입력에 묶인다 — 다른 값으로는 쓰지 못한다
    change(admin, "signup-daily-limit", body("15", "40", "올림", up, null))
        .andExpect(status().isUnprocessableContent());
    change(admin, "signup-daily-limit", body("15", "30", "올림", up, null))
        .andExpect(status().isOk());

    // 인증번호 하루 상한 — 같은 규칙
    change(admin, "code-daily-limit", body("100", "50", "내림", null, null))
        .andExpect(status().isOk());
    String codeUp = approve("인증번호 하루 상한", "50", "300", "올림", null);
    change(admin, "code-daily-limit", body("50", "300", "올림", codeUp, null))
        .andExpect(status().isOk());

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
    change(admin, "signup-daily-limit", body("20", "12", "내림", null, null))
        .andExpect(status().isOk());
    assertThat(
            count(
                "select count(*) from mlaa.service_control_current c join mlaa.outside_event e"
                    + " on e.id = c.changed_event_id where c.ctrl = '하루 가입 상한'"
                    + " and e.ctrl_value = c.ctrl_value and e.ctrl_prev = '20' and e.op_id is not null"))
        .isEqualTo(1);

    long events = count("select count(*) from mlaa.outside_event");
    // 화면이 옛 값(20)을 보고 있다 — 승인은 그 입력대로 받았어도 지금 값과 다르면 바꾸지 않는다
    String stale = approve("하루 가입 상한", "20", "25", "올림", null);
    change(admin, "signup-daily-limit", body("20", "25", "올림", stale, null))
        .andExpect(status().isConflict());
    assertThat(count("select count(*) from mlaa.outside_event")).isEqualTo(events);
    assertThat(count("select ctrl_value from mlaa.service_control_current where ctrl = '하루 가입 상한'"))
        .isEqualTo(12);

    // 바뀐 것이 없으면 거부 · 모르는 제어는 없는 주소
    change(admin, "signup-daily-limit", body("12", "12", "그대로", null, null))
        .andExpect(status().isUnprocessableContent());
    change(admin, "new-invite", body("허용", "중지", "멈춤", null, null))
        .andExpect(status().isNotFound());
  }

  @Test
  void 열림은_확인_목록을_다_채워야_하고_같은_처리로_공개_승인_기록을_남긴다() throws Exception {
    String fake = "00000000-0000-7000-8000-000000000999";
    // 확인 목록 없이
    change(admin, "signup-gate", body("닫힘", "열림", "공개", fake, null))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/public_approval"));
    // 관문 하나가 빠짐
    change(
            admin,
            "signup-gate",
            body("닫힘", "열림", "공개", fake, publicApproval(gates(List.of("root"), List.of(), true))))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/public_approval/gates"));
    // 줄이지 못하는 관문(법적 고지 · 동의)을 줄임
    change(
            admin,
            "signup-gate",
            body("닫힘", "열림", "공개", fake, publicApproval(gates(List.of(), List.of("legal"), true))))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/public_approval/gates/5/result"));
    // 줄임인데 책임자가 빔
    change(
            admin,
            "signup-gate",
            body("닫힘", "열림", "공개", fake, publicApproval(gates(List.of(), List.of("abuse"), false))))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/public_approval/gates/1/owner"));
    // 열림이 아닌데 공개 승인을 보냄
    change(
            admin,
            "signup-daily-limit",
            body("20", "10", "내림", null, publicApproval(gates(List.of(), List.of(), true))))
        .andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.outside_event where kind = '공개 승인'")).isZero();

    List<Map<String, String>> rows = gates(List.of(), List.of("abuse"), true);
    String gatesJson = JSON.writeValueAsString(rows);
    String approval = approve("가입 문", "닫힘", "열림", "공개 시범", gatesJson);
    change(admin, "signup-gate", body("닫힘", "열림", "공개 시범", approval, publicApproval(rows)))
        .andExpect(responseSchema("put", ONE, 200))
        .andExpect(jsonPath("$.public_approval_id").exists());

    mvc.perform(get(PATH).cookie(admin))
        .andExpect(responseSchema(PATH))
        .andExpect(jsonPath("$.gate.value").value("열림"))
        .andExpect(jsonPath("$.gate.effective").value("열림"))
        .andExpect(jsonPath("$.gate.public_approved").value(true))
        .andExpect(jsonPath("$.public_approval.env").value("local"))
        .andExpect(jsonPath("$.public_approval.deploy_version").value("v1.0.0"))
        .andExpect(jsonPath("$.public_approval.summary").value("통과 13 · 줄임 1 · 해당 없음 0"))
        .andExpect(jsonPath("$.public_approval.approved_by").value("운영 담당"))
        .andExpect(jsonPath("$.public_approval.gates[1].gate").value("abuse"))
        .andExpect(jsonPath("$.public_approval.gates[1].owner").value("운영 담당"))
        .andExpect(jsonPath("$.history[0].previous").value("닫힘"))
        .andExpect(jsonPath("$.history[0].value").value("열림"));
    assertThat(
            count(
                "select count(*) from mlaa.outside_event a join mlaa.outside_event c on c.at = a.at"
                    + " and c.op_id = a.op_id where a.kind = '공개 승인' and c.kind = '운영 제어 바꿈'"
                    + " and c.ctrl_value = '열림'"))
        .isEqualTo(1);
    mvc.perform(get("/api/v1/public/signup-gate")).andExpect(jsonPath("$.gate").value("열림"));
  }
}
