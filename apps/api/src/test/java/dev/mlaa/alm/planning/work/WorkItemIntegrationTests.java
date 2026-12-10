package dev.mlaa.alm.planning.work;

import static dev.mlaa.global.testing.OpenApiResponses.responseSchema;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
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
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;

/**
 * 작업(WBS 요소) — 만들기 · 계층 번호 · 계층과 기간의 검사 · 보이는 상태 · 의존(잇기 · 끊기 · 돌고 도는 의존) · 다음 작업 · 진행 상태, 권한과 조직
 * 경계, 버전 충돌과 같은 요청.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({LocalContainers.class, CapturingMail.class})
class WorkItemIntegrationTests {

  private static final String ITEMS = "/api/v1/projects/{project_id}/work-items";
  private static final String NEXT = "/api/v1/projects/{project_id}/next-work";
  private static final String DEPENDENCIES = "/api/v1/records/{record_id}/dependencies";
  private static final String END = "/api/v1/dependencies/{dependency_id}/end";
  private static final String STATUS = "/api/v1/records/{record_id}/work-status";

  @Autowired MockMvc mvc;
  @Autowired PostgreSQLContainer postgres;
  @Autowired CapturingMail.Outbox outbox;
  @Autowired AuthProperties auth;
  @Autowired SessionProperties sessionProperties;

  private PasskeyFlows flows;
  private Cookie owner;
  private Cookie admin;
  private Cookie viewer;
  private String project;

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
                mvc.perform(flows.write("/api/v1/projects", "{\"name\":\"일정 시험\"}", admin))
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    viewer = flows.workSession(owner, "viewer@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, viewer, Seeds.VIEWER_ROLE, project);
  }

  // ---------------------------------------------------------------- 도우미

  private static String values(String name, String level, @Nullable String parent, int order) {
    return """
    {"wbs.name":"%s","wbs.done":"끝났다고 볼 기준","wbs.level":"%s","wbs.order":%d%s}
    """
        .formatted(name, level, order, parent == null ? "" : ",\"wbs.parent\":\"" + parent + "\"");
  }

  private ResultActions create(String name, String fieldValues) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/projects/" + project + "/records",
            "{\"kind\":\"WBS 요소\",\"title\":\"%s\",\"field_values\":%s}"
                .formatted(name, fieldValues),
            admin));
  }

  private String work(String name, String level, @Nullable String parent, int order)
      throws Exception {
    return flows
        .body(create(name, values(name, level, parent, order)).andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions update(String id, int base, String name, String fieldValues)
      throws Exception {
    return mvc.perform(
        flows.put(
            "/api/v1/records/" + id,
            "{\"base_version\":%d,\"title\":\"%s\",\"field_values\":%s}"
                .formatted(base, name, fieldValues),
            admin));
  }

  /** 고른 상태를 바꾼 새 버전 — 다른 칸은 그대로 */
  private void pick(String id, int base, String name, String status, int order) throws Exception {
    update(
            id,
            base,
            name,
            """
            {"wbs.name":"%s","wbs.done":"끝났다고 볼 기준","wbs.level":"작업 패키지","wbs.order":%d,
             "wbs.status":"%s"}
            """
                .formatted(name, order, status))
        .andExpect(status().isOk());
  }

  private ResultActions link(String after, String before, String kind, int base, Cookie who)
      throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/records/" + after + "/dependencies",
            "{\"before_id\":\"%s\",\"kind\":\"%s\",\"base_version\":%d}"
                .formatted(before, kind, base),
            who));
  }

  private ResultActions linkWithKey(String after, String before, String key) throws Exception {
    return mvc.perform(
        MockMvcRequestBuilders.post("/api/v1/records/" + after + "/dependencies")
            .with(SecurityMockMvcRequestPostProcessors.csrf())
            .header("Idempotency-Key", key)
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                "{\"before_id\":\"%s\",\"kind\":\"실행 선행\",\"base_version\":1}".formatted(before))
            .cookie(admin));
  }

  private ResultActions items(String query, Cookie who) throws Exception {
    return mvc.perform(get("/api/v1/projects/" + project + "/work-items" + query).cookie(who));
  }

  private int count(String sql) throws Exception {
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row = statement.executeQuery(sql)) {
      assertThat(row.next()).isTrue();
      return row.getInt(1);
    }
  }

  // ---------------------------------------------------------------- 시험

  @Test
  void 계층_번호는_상위와_형제_안_순서로_매기고_상위로_좁혀_한_쪽씩_읽는다() throws Exception {
    String design = work("설계", "요약", null, 2);
    String plan = work("기획", "요약", null, 1);
    String screen = work("화면 설계", "작업 패키지", design, 2);
    String data = work("데이터 설계", "작업 패키지", design, 1);
    work("설계 검토 끝", "마일스톤", design, 3);

    // 기본 차례 = WBS 번호 — 기획(1) · 설계(2) · 데이터 설계(2.1) · 화면 설계(2.2) · 설계 검토 끝(2.3)
    items("", viewer)
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", ITEMS, 200))
        .andExpect(jsonPath("$.total").value(5))
        .andExpect(jsonPath("$.items[0].id").value(plan))
        .andExpect(jsonPath("$.items[0].wbs_no").value("1"))
        .andExpect(jsonPath("$.items[0].no").value("WBS-0002"))
        .andExpect(jsonPath("$.items[1].id").value(design))
        .andExpect(jsonPath("$.items[1].children_left").value(3))
        .andExpect(jsonPath("$.items[2].id").value(data))
        .andExpect(jsonPath("$.items[2].wbs_no").value("2.1"))
        .andExpect(jsonPath("$.items[3].id").value(screen))
        .andExpect(jsonPath("$.items[3].wbs_no").value("2.2"))
        .andExpect(jsonPath("$.items[4].wbs_no").value("2.3"))
        .andExpect(jsonPath("$.items[4].state").value("초안"))
        .andExpect(jsonPath("$.items[4].status").value("다음 예정"));

    // 맨 위 작업만, 그다음 누른 작업의 하위만
    items("?filter=parent:eq:none", viewer)
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[1].id").value(design));
    items("?filter=parent:eq:" + design + "&size=25", viewer)
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.size").value(25))
        .andExpect(jsonPath("$.items[0].id").value(data));

    // 찾기 · 계층 거르기 · 쪽
    items("?q=화면", viewer)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(screen));
    items("?filter=level:eq:마일스톤", viewer).andExpect(jsonPath("$.total").value(1));
    items("?size=25&page=2", viewer)
        .andExpect(jsonPath("$.total").value(5))
        .andExpect(jsonPath("$.items.length()").value(0));
    items("?filter=단계:eq:설계", viewer).andExpect(status().isUnprocessableContent());
  }

  @Test
  void 계층과_기간의_규칙을_어긴_작업은_저장하지_않는다() throws Exception {
    String summary = work("설계", "요약", null, 1);
    String child = work("화면 설계", "작업 패키지", summary, 1);
    String milestone = work("설계 검토 끝", "마일스톤", null, 2);

    // 마일스톤 아래에는 달 수 없다
    create("검토 준비", values("검토 준비", "작업 패키지", milestone, 1))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.parent"));
    // 자기 아래 작업을 상위로 고를 수 없다(계층의 순환)
    update(summary, 1, "설계", values("설계", "요약", child, 1))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.parent"));
    update(summary, 1, "설계", values("설계", "요약", summary, 1))
        .andExpect(status().isUnprocessableContent());
    // 하위 작업이 있으면 마일스톤으로 바꿀 수 없다
    update(summary, 1, "설계", values("설계", "마일스톤", null, 1))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.level"));
    // 마감이 시작 예정보다 앞 · 없는 날짜 · 순서 0
    create(
            "기간",
            """
            {"wbs.name":"기간","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":1,
             "wbs.start_plan":"2026-12-10","wbs.due":"2026-12-09"}
            """)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.due"));
    create(
            "날짜",
            """
            {"wbs.name":"날짜","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":1,
             "wbs.due":"2026-02-30"}
            """)
        .andExpect(status().isUnprocessableContent());
    create("순서", values("순서", "작업 패키지", null, 0)).andExpect(status().isUnprocessableContent());
    assertThat(count("select count(*) from mlaa.record where kind = 'WBS 요소'")).isEqualTo(3);
  }

  @Test
  void 보이는_상태는_고른_값과_의존에서_계산하고_실제_시작과_끝은_고른_때다() throws Exception {
    String first = work("요구 정리", "작업 패키지", null, 1);
    String second = work("화면 설계", "작업 패키지", null, 2);

    String dependency =
        flows
            .body(
                link(second, first, "실행 선행", 1, admin)
                    .andExpect(status().isOk())
                    .andExpect(responseSchema("post", DEPENDENCIES, 200)))
            .path("id")
            .asString();
    // 앞 작업이 끝나지 않았으면 준비 안 됨 — 기다리는 것 한 줄에 앞 작업
    items("?filter=status:eq:준비 안 됨", viewer)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(second));
    mvc.perform(get("/api/v1/records/" + second + "/work-status").cookie(viewer))
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", STATUS, 200))
        .andExpect(jsonPath("$.status").value("준비 안 됨"))
        .andExpect(jsonPath("$.waiting_kind").value("앞 작업"))
        .andExpect(jsonPath("$.waiting").value("WBS-0001 요구 정리"));

    // 앞 작업을 진행 중 → 완료로 — 실제 시작 · 끝이 생기고 뒤 작업이 다음 예정으로 풀린다
    pick(first, 1, "요구 정리", "진행 중", 1);
    items("?filter=status:eq:진행 중", viewer)
        .andExpect(jsonPath("$.items[0].id").value(first))
        .andExpect(jsonPath("$.items[0].actual_start").exists())
        .andExpect(jsonPath("$.items[0].actual_end").doesNotExist());
    pick(first, 2, "요구 정리", "완료", 1);
    items("", viewer)
        .andExpect(jsonPath("$.items[0].status").value("완료"))
        .andExpect(jsonPath("$.items[0].actual_end").exists())
        .andExpect(jsonPath("$.items[1].status").value("다음 예정"));
    mvc.perform(get("/api/v1/records/" + second + "/work-status").cookie(viewer))
        .andExpect(jsonPath("$.status").value("다음 예정"))
        .andExpect(jsonPath("$.waiting").doesNotExist());
    mvc.perform(get("/api/v1/records/" + second + "/dependencies").cookie(viewer))
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", DEPENDENCIES, 200))
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(dependency))
        .andExpect(jsonPath("$.items[0].before.id").value(first))
        .andExpect(jsonPath("$.items[0].before.version").value(1))
        .andExpect(jsonPath("$.items[0].before_name").value("요구 정리"))
        .andExpect(jsonPath("$.items[0].before_done").value(true))
        .andExpect(jsonPath("$.items[0].after_status").value("다음 예정"));

    // 마감이 지났는데 끝나지 않았으면 마감 지남
    update(
            second,
            1,
            "화면 설계",
            """
            {"wbs.name":"화면 설계","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":2,
             "wbs.due":"2020-01-01"}
            """)
        .andExpect(status().isOk());
    items("?filter=overdue:eq:true", viewer)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(second))
        .andExpect(jsonPath("$.items[0].overdue").value(true));
    // 작업이 아닌 기록의 진행 상태는 없는 것으로
    String area = flows.functionArea(admin, project);
    mvc.perform(get("/api/v1/records/" + area + "/work-status").cookie(viewer))
        .andExpect(status().isNotFound());
  }

  @Test
  void 의존은_겹치거나_돌면_잇지_않고_끊어도_지우지_않는다() throws Exception {
    String a = work("가", "작업 패키지", null, 1);
    String b = work("나", "작업 패키지", null, 2);
    String c = work("다", "작업 패키지", null, 3);

    String ab =
        flows.body(link(b, a, "실행 선행", 1, admin).andExpect(status().isOk())).path("id").asString();
    link(c, b, "검증 의존", 1, admin).andExpect(status().isOk());
    // 같은 두 작업 · 같은 종류 · 자기 자신 · 돌고 도는 의존 · 모르는 종류
    link(b, a, "실행 선행", 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/before_id"));
    link(a, a, "실행 선행", 1, admin).andExpect(status().isUnprocessableContent());
    link(a, c, "실행 선행", 1, admin)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/before_id"));
    link(a, b, "먼저", 1, admin).andExpect(status().isUnprocessableContent());
    // 종류가 다르면 같은 두 작업도 잇는다
    link(b, a, "산출물 의존", 1, admin).andExpect(status().isOk());
    // 내가 본 버전이 지금과 다르면 저장하지 않는다
    link(c, a, "실행 선행", 2, admin).andExpect(status().isConflict());
    // 볼 수만 있는 계정은 잇지 못한다
    link(c, a, "실행 선행", 1, viewer).andExpect(status().isForbidden());
    assertThat(count("select count(*) from mlaa.wbs_dependency")).isEqualTo(3);

    // 같은 요청은 한 번만 — 같은 의존 ID를 돌려준다
    String key = UUID.randomUUID().toString();
    String once =
        flows.body(linkWithKey(c, a, key).andExpect(status().isOk())).path("id").asString();
    String again =
        flows.body(linkWithKey(c, a, key).andExpect(status().isOk())).path("id").asString();
    assertThat(again).isEqualTo(once);
    assertThat(count("select count(*) from mlaa.wbs_dependency")).isEqualTo(4);

    // 끊기 — 줄은 남고 끊은 시각이 생긴다. 다시 끊으면 거부, 끊은 것도 달라고 하면 보인다
    mvc.perform(flows.write("/api/v1/dependencies/" + ab + "/end", "{\"base_version\":1}", admin))
        .andExpect(status().isOk())
        .andExpect(responseSchema("post", END, 200))
        .andExpect(jsonPath("$.ended_at").exists());
    mvc.perform(flows.write("/api/v1/dependencies/" + ab + "/end", "{\"base_version\":1}", admin))
        .andExpect(status().isUnprocessableContent());
    mvc.perform(get("/api/v1/records/" + b + "/dependencies").cookie(viewer))
        .andExpect(jsonPath("$.total").value(2));
    mvc.perform(get("/api/v1/records/" + b + "/dependencies?include_ended=true").cookie(viewer))
        .andExpect(jsonPath("$.total").value(3));
    assertThat(count("select count(*) from mlaa.wbs_dependency where ended_at is not null"))
        .isEqualTo(1);
    // 끊은 뒤에는 같은 것을 다시 이을 수 있다(새 줄)
    link(b, a, "실행 선행", 1, admin).andExpect(status().isOk());
    // 목록 줄에 앞 작업이 WBS 번호 차례로 실린다 — 같은 앞 작업에 종류가 다른 의존이 둘이면 줄도 둘
    items("?sort=wbs_no", admin)
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.items[?(@.id == '" + c + "')].predecessors[*].wbs_no")
                .value(contains("1", "2")))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + b + "')].predecessors[*].wbs_no")
                .value(contains("1", "1")))
        .andExpect(
            jsonPath("$.items[?(@.id == '" + b + "')].predecessors[*].kind")
                .value(contains("산출물 의존", "실행 선행")))
        .andExpect(jsonPath("$.items[?(@.id == '" + a + "')].predecessors[*]").value(empty()));
    // 잇기 · 끊기는 허용도 거부도 감사에 남는다
    assertThat(
            count(
                "select count(*) from mlaa.audit_log where action_id = 'P-TASK' and target_id = '"
                    + b
                    + "'"))
        .isGreaterThanOrEqualTo(4);
  }

  @Test
  void 다음_작업은_앞_작업이_끝난_것만_연결된_요구의_우선순위_순으로_낸다() throws Exception {
    String area = flows.functionArea(admin, project);
    String must = requirement(area, "로그인", "필수");
    String could = requirement(area, "테마", "선택");
    String plain = work("문서 정리", "작업 패키지", null, 1);
    String low = work("테마 고르기", "작업 패키지", null, 2);
    String high = work("로그인 화면", "작업 패키지", null, 3);
    String waiting = work("로그인 시험", "작업 패키지", null, 4);
    String blockedOne = work("배포", "작업 패키지", null, 5);

    traceLink(low, could).andExpect(status().isCreated());
    traceLink(high, must).andExpect(status().isCreated());
    // 요구–WBS 연결은 작업에서 요구로만
    traceLink(must, high).andExpect(status().isUnprocessableContent());
    link(waiting, high, "실행 선행", 1, admin).andExpect(status().isOk());
    pick(blockedOne, 1, "배포", "차단", 5);

    // 필수에 이어진 작업 → 선택에 이어진 작업 → 이어진 요구가 없는 작업. 기다리는 작업 · 차단은 빠진다
    mvc.perform(get("/api/v1/projects/" + project + "/next-work").cookie(viewer))
        .andExpect(status().isOk())
        .andExpect(responseSchema("get", NEXT, 200))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[0].id").value(high))
        .andExpect(jsonPath("$.items[0].moscow").value("필수"))
        .andExpect(jsonPath("$.items[1].id").value(low))
        .andExpect(jsonPath("$.items[1].moscow").value("선택"))
        .andExpect(jsonPath("$.items[2].id").value(plain))
        .andExpect(jsonPath("$.items[2].moscow").doesNotExist());
    items("", viewer)
        .andExpect(jsonPath("$.items[2].linked_requirements[0].id").value(must))
        .andExpect(jsonPath("$.items[2].linked_requirements[0].no").exists())
        .andExpect(jsonPath("$.items[4].status").value("차단"));

    // 앞 작업을 끝내면 기다리던 작업이 다음 작업에 든다
    pick(high, 1, "로그인 화면", "완료", 3);
    mvc.perform(get("/api/v1/projects/" + project + "/next-work").cookie(viewer))
        .andExpect(jsonPath("$.total").value(3))
        .andExpect(jsonPath("$.items[2].id").value(waiting));
  }

  @Test
  void 담당은_줄에_함께_실리고_담당으로_거른다() throws Exception {
    String mine = work("화면 설계", "작업 패키지", null, 1);
    work("데이터 설계", "작업 패키지", null, 2);
    String member = member("admin@example.test");
    mvc.perform(
            flows.put(
                "/api/v1/records/" + mine + "/assignment",
                "{\"member_id\":\"%s\",\"current_assignment_id\":null}".formatted(member),
                owner))
        .andExpect(status().isOk());
    items("", viewer)
        .andExpect(responseSchema("get", ITEMS, 200))
        .andExpect(jsonPath("$.items[0].assignee.member_id").value(member))
        .andExpect(jsonPath("$.items[1].assignee").doesNotExist());
    items("?filter=assignee:eq:" + member, viewer)
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.items[0].id").value(mine));
  }

  @Test
  void 다른_조직의_작업과_의존은_없는_것으로_답한다() throws Exception {
    String a = work("가", "작업 패키지", null, 1);
    String b = work("나", "작업 패키지", null, 2);
    String dependency =
        flows.body(link(b, a, "실행 선행", 1, admin).andExpect(status().isOk())).path("id").asString();
    Cookie stranger = flows.ownerSession("stranger@example.test", "다른 조직");

    items("", stranger).andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/projects/" + project + "/next-work").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + b + "/dependencies").cookie(stranger))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/v1/records/" + b + "/work-status").cookie(stranger))
        .andExpect(status().isNotFound());
    link(b, a, "검증 의존", 1, stranger).andExpect(status().isNotFound());
    mvc.perform(
            flows.write(
                "/api/v1/dependencies/" + dependency + "/end", "{\"base_version\":1}", stranger))
        .andExpect(status().isNotFound());
    assertThat(count("select count(*) from mlaa.wbs_dependency where ended_at is null"))
        .isEqualTo(1);
  }

  @Test
  void 단계는_맨_위_작업에만_적고_아래로_물려주며_작업_코드는_겹치지_않는다() throws Exception {
    String root =
        flows
            .body(
                create(
                        "설계 묶음",
                        """
                        {"wbs.name":"설계 묶음","wbs.level":"요약","wbs.order":1,
                         "wbs.phase":"설계","wbs.code":"D-100"}
                        """)
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    String child = work("화면 설계", "작업 패키지", root, 1);
    String other = work("배포 준비", "작업 패키지", null, 2);

    // 하위 작업에는 단계를 적지 못한다 · 작업 코드는 프로젝트 안에서 하나 · 완료 기준은 요약만 비운다
    create(
            "데이터 설계",
            """
            {"wbs.name":"데이터 설계","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":2,
             "wbs.parent":"%s","wbs.phase":"개발"}
            """
                .formatted(root))
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.phase"));
    create(
            "겹친 코드",
            """
            {"wbs.name":"겹친 코드","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":3,
             "wbs.code":"D-100"}
            """)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.code"));
    create("기준 없음", "{\"wbs.name\":\"기준 없음\",\"wbs.level\":\"작업 패키지\",\"wbs.order\":3}")
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.done"));
    // 자기 코드를 그대로 둔 고치기는 겹침이 아니다
    update(
            root,
            1,
            "설계 묶음",
            """
            {"wbs.name":"설계 묶음","wbs.level":"요약","wbs.order":1,
             "wbs.phase":"설계","wbs.code":"D-100","wbs.size":"3주"}
            """)
        .andExpect(status().isOk());

    items("", viewer)
        .andExpect(responseSchema("get", ITEMS, 200))
        .andExpect(jsonPath("$.items[0].phase").value("설계"))
        .andExpect(jsonPath("$.items[1].id").value(child))
        .andExpect(jsonPath("$.items[1].phase").value("설계"))
        .andExpect(jsonPath("$.items[1].field_values['wbs.phase']").doesNotExist())
        .andExpect(jsonPath("$.items[2].phase").doesNotExist());
    items("?filter=phase:eq:설계", viewer)
        .andExpect(jsonPath("$.total").value(2))
        .andExpect(jsonPath("$.items[1].id").value(child));
    items("?sort=-phase", viewer).andExpect(jsonPath("$.items[0].id").value(root));
    items("?filter=phase:eq:없는 단계", viewer).andExpect(status().isUnprocessableContent());

    // 같은 앞 작업에 종류가 다른 의존이 둘이면 앞 작업 줄도 둘 — 종류가 함께 실린다
    link(other, child, "실행 선행", 1, admin).andExpect(status().isOk());
    link(other, child, "검증 의존", 1, admin).andExpect(status().isOk());
    items("", viewer)
        .andExpect(responseSchema("get", ITEMS, 200))
        .andExpect(jsonPath("$.items[2].predecessors.length()").value(2))
        .andExpect(jsonPath("$.items[2].predecessors[0].id").value(child))
        .andExpect(jsonPath("$.items[2].predecessors[0].kind").value("검증 의존"))
        .andExpect(jsonPath("$.items[2].predecessors[1].kind").value("실행 선행"));
  }

  @Test
  void 가져온_실제_시작과_끝은_만들_때만_적고_상태를_바꾸기_전까지_그날로_보인다() throws Exception {
    String id =
        flows
            .body(
                create(
                        "지난 일",
                        """
                        {"wbs.name":"지난 일","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":1,
                         "wbs.status":"완료","wbs.actual_start_src":"2026-11-02","wbs.actual_end_src":"2026-11-05"}
                        """)
                    .andExpect(status().isCreated()))
            .path("id")
            .asString();
    create(
            "거꾸로",
            """
            {"wbs.name":"거꾸로","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":2,
             "wbs.actual_start_src":"2026-11-05","wbs.actual_end_src":"2026-11-02"}
            """)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.actual_end_src"));

    JsonNode first = flows.body(items("", viewer).andExpect(responseSchema("get", ITEMS, 200)));
    assertThat(OffsetDateTime.parse(first.at("/items/0/actual_start").asString()).toInstant())
        .isEqualTo(Instant.parse("2026-11-01T15:00:00Z"));
    assertThat(OffsetDateTime.parse(first.at("/items/0/actual_end").asString()).toInstant())
        .isEqualTo(Instant.parse("2026-11-04T15:00:00Z"));

    // 고칠 때는 앞 버전의 값을 그대로 이어야 한다 — 바꾸거나 빼면 저장하지 않는다
    update(
            id,
            1,
            "지난 일",
            """
            {"wbs.name":"지난 일","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":1,
             "wbs.status":"완료","wbs.actual_start_src":"2026-11-03","wbs.actual_end_src":"2026-11-05"}
            """)
        .andExpect(status().isUnprocessableContent())
        .andExpect(jsonPath("$.errors[0].field").value("/field_values/wbs.actual_start_src"));
    update(
            id,
            1,
            "지난 일",
            "{\"wbs.name\":\"지난 일\",\"wbs.done\":\"기준\",\"wbs.level\":\"작업 패키지\",\"wbs.order\":1}")
        .andExpect(status().isUnprocessableContent());

    // 완료에서 벗어났다 다시 완료가 되면 끝은 그때다(가져온 시작은 그대로)
    String moving =
        """
        {"wbs.name":"지난 일","wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":1,
         "wbs.status":"%s","wbs.actual_start_src":"2026-11-02","wbs.actual_end_src":"2026-11-05"}
        """;
    update(id, 1, "지난 일", moving.formatted("진행 중")).andExpect(status().isOk());
    items("", viewer).andExpect(jsonPath("$.items[0].actual_end").doesNotExist());
    update(id, 2, "지난 일", moving.formatted("완료")).andExpect(status().isOk());
    JsonNode again = flows.body(items("", viewer));
    assertThat(OffsetDateTime.parse(again.at("/items/0/actual_start").asString()).toInstant())
        .isEqualTo(Instant.parse("2026-11-01T15:00:00Z"));
    assertThat(OffsetDateTime.parse(again.at("/items/0/actual_end").asString()).toInstant())
        .isAfter(Instant.parse("2026-11-30T00:00:00Z"));
  }

  @Test
  void 상태는_담당과_프로젝트_관리자가_고르고_담당의_편집_권한이_줄에_실린다() throws Exception {
    Cookie editor = flows.workSession(owner, "editor@example.test", Seeds.MEMBER_ROLE);
    flows.grantProjectRole(owner, editor, Seeds.PROJECT_MEMBER_ROLE, project);
    String id = work("화면 구현", "작업 패키지", null, 1);
    String watched = work("검수", "작업 패키지", null, 2);
    String picked =
        """
        {"base_version":%d,"title":"화면 구현","field_values":{"wbs.name":"화면 구현",
         "wbs.done":"끝났다고 볼 기준","wbs.level":"작업 패키지","wbs.order":1,"wbs.status":"진행 중"%s}}
        """;

    // 쓰기 권한이 있어도 담당이 아니면 상태를 고르지 못한다 — 다른 칸은 고친다
    mvc.perform(flows.put("/api/v1/records/" + id, picked.formatted(1, ""), editor))
        .andExpect(status().isForbidden());
    mvc.perform(
            flows.put(
                "/api/v1/records/" + id,
                """
                {"base_version":1,"title":"화면 구현","field_values":{"wbs.name":"화면 구현",
                 "wbs.done":"끝났다고 볼 기준","wbs.level":"작업 패키지","wbs.order":1,"wbs.size":"2일"}}
                """,
                editor))
        .andExpect(status().isOk());
    // 상태를 골라 만드는 것도 담당을 정할 수 있는 사람만
    mvc.perform(
            flows.write(
                "/api/v1/projects/" + project + "/records",
                """
                {"kind":"WBS 요소","title":"바로 시작","field_values":{"wbs.name":"바로 시작",
                 "wbs.done":"기준","wbs.level":"작업 패키지","wbs.order":3,"wbs.status":"진행 중"}}
                """,
                editor))
        .andExpect(status().isForbidden());

    // 담당이 되면 고른다 — 프로젝트 관리자(담당을 정할 수 있는 사람)는 담당이 아니어도 고른다
    assign(id, member("editor@example.test"));
    mvc.perform(
            flows.put("/api/v1/records/" + id, picked.formatted(2, ",\"wbs.size\":\"2일\""), editor))
        .andExpect(status().isOk());
    pick(watched, 1, "검수", "차단", 2);

    // 담당인데 고칠 수 없는 사람 — 보는 권한만 있는 구성원
    assign(watched, member("viewer@example.test"));
    items("", viewer)
        .andExpect(responseSchema("get", ITEMS, 200))
        .andExpect(jsonPath("$.items[0].assignee.can_edit").value(true))
        .andExpect(jsonPath("$.items[1].assignee.can_edit").value(false));
    mvc.perform(get("/api/v1/records/" + watched + "/assignment").cookie(viewer))
        .andExpect(responseSchema("get", "/api/v1/records/{record_id}/assignment", 200))
        .andExpect(jsonPath("$.shown_assignee.can_edit").value(false));
  }

  private void assign(String record, String member) throws Exception {
    mvc.perform(
            flows.put(
                "/api/v1/records/" + record + "/assignment",
                "{\"member_id\":\"%s\",\"current_assignment_id\":null}".formatted(member),
                owner))
        .andExpect(status().isOk());
  }

  private String member(String email) throws Exception {
    try (var connection = DbAccounts.connectAsAdmin(postgres);
        var statement = connection.createStatement();
        var row =
            statement.executeQuery(
                "select id::text from mlaa.member where email = '" + email + "'")) {
      assertThat(row.next()).isTrue();
      return row.getString(1);
    }
  }

  private String requirement(String area, String title, String moscow) throws Exception {
    return flows
        .body(
            mvc.perform(
                    flows.write(
                        "/api/v1/projects/" + project + "/records",
                        """
                        {"kind":"요구","title":"%s","field_values":{"req.class":"기능","req.status":"후보",
                         "req.group":"%s","req.order":1,"aci_lines":[{"client_line_key":"k1",
                         "aci.text":"된다","aci.line_kind":"수용 기준","aci.release":"R1",
                         "aci.moscow":"%s","aci.cleanup":"정리됨"}]}}
                        """
                            .formatted(title, area, moscow),
                        admin))
                .andExpect(status().isCreated()))
        .path("id")
        .asString();
  }

  private ResultActions traceLink(String from, String to) throws Exception {
    return mvc.perform(
        flows.write(
            "/api/v1/trace-links",
            "{\"from_id\":\"%s\",\"to_id\":\"%s\",\"to_ver\":1,\"kind\":\"요구–WBS 연결\"}"
                .formatted(from, to),
            admin));
  }
}
