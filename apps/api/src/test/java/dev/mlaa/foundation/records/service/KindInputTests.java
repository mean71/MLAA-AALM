package dev.mlaa.foundation.records.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.foundation.records.spi.KindSource;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;

/** 칸 속성 넷 — 서버가 채우는 칸 · 승인 전용 값 · 기본값 · 고칠 때 생략의 뜻이 지금까지의 요구 · 기능 영역 입력 준비와 같게 걸린다 */
class KindInputTests {

  private static KindRegistry registry;
  private static KindDefinition area;
  private static KindDefinition requirement;

  private final KindInput input = new KindInput();

  @BeforeAll
  static void 정의_읽기() throws IOException {
    registry = new KindRegistry(List.of());
    area = registry.find(KindInput.AREA);
    requirement = registry.find(KindInput.REQUIREMENT);
  }

  // ---------------------------------------------------------------- 기능 영역

  @Test
  void 영역_만들기_번호_열쇠만_보내도_거부() {
    Map<String, Object> given = new HashMap<>();
    given.put("rg.no", null);
    refused(() -> input.forCreate(area, given), ErrorCode.SCHEMA_VIOLATION, "/field_values/rg.no");
  }

  @Test
  void 영역_만들기_상태_승인은_거부() {
    refused(
        () -> input.forCreate(area, Map.of("rg.status", "승인")),
        ErrorCode.VALUE_CHECK_FAILED,
        "/field_values/rg.status");
  }

  @Test
  void 영역_만들기_번호와_승인을_함께_보내면_번호_거부가_먼저() {
    refused(
        () -> input.forCreate(area, Map.of("rg.status", "승인", "rg.no", "RG-1")),
        ErrorCode.SCHEMA_VIOLATION,
        "/field_values/rg.no");
  }

  @Test
  void 영역_만들기_상태_생략_null은_후보_값은_그대로() {
    assertThat(input.forCreate(area, null)).containsEntry("rg.status", "후보");
    Map<String, Object> blank = new HashMap<>();
    blank.put("rg.status", null);
    assertThat(input.forCreate(area, blank)).containsEntry("rg.status", "후보");
    assertThat(input.forCreate(area, Map.of("rg.status", "보류"))).containsEntry("rg.status", "보류");
  }

  @Test
  void 영역_만들기_번호는_자리_값으로_검증하고_번호를_매긴_뒤_바꾼다() {
    Map<String, Object> values = input.forCreate(area, Map.of());
    assertThat(values).containsEntry("rg.no", "-");
    KindValidator.validate(area, values);
    assertThat(input.filled(area, values, "RG-0001")).containsEntry("rg.no", "RG-0001");
  }

  @Test
  void 영역_고치기_번호는_앞_판_값_상태는_기본값을_넣지_않는다() {
    Map<String, Object> values =
        input.forValuesUpdate(area, Map.of("rg.abbr", "약칭"), () -> Map.of("rg.no", "RG-0007"));
    assertThat(values).containsEntry("rg.no", "RG-0007").doesNotContainKey("rg.status");
    refused(
        () -> input.forValuesUpdate(area, Map.of("rg.no", "RG-9"), Map::of),
        ErrorCode.SCHEMA_VIOLATION,
        "/field_values/rg.no");
    refused(
        () -> input.forValuesUpdate(area, Map.of("rg.status", "승인"), Map::of),
        ErrorCode.VALUE_CHECK_FAILED,
        "/field_values/rg.status");
  }

  // ---------------------------------------------------------------- 요구

  @Test
  void 요구_만들기_분야_생략_null은_빈_목록_드라이버_생략_null은_아니오() {
    Map<String, Object> omitted = input.forCreate(requirement, null);
    assertThat(omitted).containsEntry("rqa.area", List.of()).containsEntry("req.driver", false);
    Map<String, Object> blank = new HashMap<>();
    blank.put("rqa.area", null);
    blank.put("req.driver", null);
    assertThat(input.forCreate(requirement, blank))
        .containsEntry("rqa.area", List.of())
        .containsEntry("req.driver", false);
    assertThat(input.forCreate(requirement, Map.of("rqa.area", List.of("보안"), "req.driver", true)))
        .containsEntry("rqa.area", List.of("보안"))
        .containsEntry("req.driver", true);
  }

  @Test
  void 요구_고치기_분야_생략_null은_빈_목록() {
    assertThat(input.forValuesUpdate(requirement, Map.of(), Map::of))
        .containsEntry("rqa.area", List.of());
    Map<String, Object> blank = new HashMap<>();
    blank.put("rqa.area", null);
    assertThat(input.forValuesUpdate(requirement, blank, Map::of))
        .containsEntry("rqa.area", List.of());
  }

  @Test
  void 요구_고치기_드라이버_생략은_앞_판_값_앞_판에도_없으면_없는_채() {
    assertThat(input.forValuesUpdate(requirement, Map.of(), () -> Map.of("req.driver", true)))
        .containsEntry("req.driver", true);
    assertThat(input.forValuesUpdate(requirement, Map.of(), Map::of))
        .doesNotContainKey("req.driver");
  }

  @Test
  void 요구_고치기_드라이버_null은_null이_검증으로_가고_앞_판은_읽지_않는다() {
    AtomicInteger reads = new AtomicInteger();
    Supplier<Map<String, Object>> previous =
        () -> {
          reads.incrementAndGet();
          return Map.of("req.driver", true);
        };
    Map<String, Object> blank = new HashMap<>();
    blank.put("req.driver", null);
    Map<String, Object> values = input.forValuesUpdate(requirement, blank, previous);
    assertThat(values).containsKey("req.driver");
    assertThat(values.get("req.driver")).isNull();
    assertThat(reads).hasValue(0);
  }

  @Test
  void 칸_속성_없는_종류는_보낸_값_묶음_그대로() {
    KindDefinition plain = registry.find("결정");
    Map<String, Object> given = Map.of("dec.date", "2026-12-03");
    assertThat(input.forValuesUpdate(plain, given, Map::of)).isSameAs(given);
    assertThat(input.filled(plain, new LinkedHashMap<>(given), "D-1")).isNull();
  }

  // ---------------------------------------------------------------- 칸 경로

  @Test
  void 칸_경로_번호가_바뀌면_거부_승인이_새로_들어오면_거부_그대로면_통과() {
    Map<String, Object> before = Map.of("rg.no", "RG-0001", "rg.status", "후보");
    refused(
        () -> input.forChangesUpdate(area, Map.of("rg.no", "RG-9", "rg.status", "후보"), before),
        ErrorCode.SCHEMA_VIOLATION,
        "/field_values/rg.no");
    refused(
        () -> input.forChangesUpdate(area, Map.of("rg.no", "RG-0001", "rg.status", "승인"), before),
        ErrorCode.VALUE_CHECK_FAILED,
        "/field_values/rg.status");
    input.forChangesUpdate(area, before, before);
    Map<String, Object> approved = Map.of("rg.no", "RG-0001", "rg.status", "승인");
    input.forChangesUpdate(area, approved, approved);
  }

  // ---------------------------------------------------------------- 걸리지 않는 길

  @Test
  void 미리_검증은_칸_속성을_걸지_않는다() {
    KindInput unused = mock(KindInput.class);
    RecordMapper mapper = mock(RecordMapper.class);
    AuthorizationPort permissions = mock(AuthorizationPort.class);
    AuditLog audit = mock(AuditLog.class);
    DbScope scope = mock(DbScope.class);
    LineStores lineStores = mock(LineStores.class);
    HeadStores headStores = mock(HeadStores.class);
    RecordViews views = new RecordViews(registry, lineStores, headStores);
    RecordVisibility visibility = new RecordVisibility(mapper, permissions, audit);
    KindRules rules = new KindRules(mapper, lineStores, views, List.of());
    RecordService records =
        new RecordService(
            mapper,
            registry,
            mock(VersionFollowers.class),
            permissions,
            mock(WriteTemplate.class),
            scope,
            Clock.systemUTC(),
            mock(AssignmentReader.class),
            visibility,
            views,
            new RecordQueryService(mapper, registry, scope, audit, visibility, views),
            unused,
            rules,
            new VersionWriter(mapper, headStores, lineStores, mock(FieldReferences.class), rules));
    // 번호 · 승인을 실어 보내도 미리 검증은 값 검사만 한다(지금과 같음)
    records.validate(
        UUID.randomUUID(), KindInput.AREA, "영역", Map.of("rg.no", "RG-1", "rg.status", "승인"));
    verifyNoInteractions(unused);
  }

  // ---------------------------------------------------------------- 정의 검사

  @Test
  void 제품_정의는_칸_속성_검사를_지난다() {
    assertThat(area.fields())
        .anySatisfy(field -> assertThat(field.fill()).isEqualTo(KindInput.RECORD_NO));
    assertThat(requirement.fields())
        .anySatisfy(field -> assertThat(field.onUpdateOmit()).isEqualTo(KindInput.OMIT_KEEP));
  }

  @Test
  void 어긋난_칸_속성은_기동_거부() {
    List<String> codes = List.of("후보", "승인");
    // 서버가 채우는 칸은 record_no만
    rejected(field("a.no", "text", null, "번호", null, null, null));
    // 서버가 채우는 칸은 글 칸만
    rejected(field("a.no", "integer", null, KindInput.RECORD_NO, null, null, null));
    // 승인 전용 값은 코드 값 가운데
    rejected(field("a.st", "code", codes, null, "확정", null, null));
    // 기본값은 칸 형에 맞게
    rejected(field("a.st", "code", codes, null, null, "없음", null));
    rejected(field("a.flag", "boolean", null, null, null, "예", null));
    rejected(field("a.list", "code-list", codes, null, null, List.of("없음"), null));
    // 처음 값과 기본값을 함께
    rejected(
        new KindDefinition.Field(
            "a.st", "code", false, codes, null, null, null, null, null, "후보", null, null, "후보",
            null));
    // 고칠 때 생략 default인데 기본값 없음 · 모르는 값
    rejected(field("a.text", "text", null, null, null, null, KindInput.OMIT_DEFAULT));
    rejected(field("a.text", "text", null, null, null, null, "drop"));
    // 승인 전용 값을 기본값 · 처음 값으로 — 쓰기 권한만으로 승인 값이 저장되는 길
    rejected(field("a.st", "code", codes, null, "승인", "승인", null));
    rejected(
        new KindDefinition.Field(
            "a.st", "code", false, codes, null, null, null, null, null, "승인", null, "승인", null,
            null));
    // 기본값도 저장할 때와 같은 값 검사 — 없는 날짜 · 최솟값 밖 · 길이 초과 · 겹침 금지 목록의 겹침 · 빈 글
    rejected(field("a.day", "date", null, null, null, "2026-02-30", null));
    rejected(
        new KindDefinition.Field(
            "a.n", "integer", false, null, null, 1, null, null, null, null, null, null, 0, null));
    rejected(
        new KindDefinition.Field(
            "a.text", "text", false, null, 2, null, null, null, null, null, null, null, "글자셋",
            null));
    rejected(
        new KindDefinition.Field(
            "a.list",
            "code-list",
            false,
            codes,
            null,
            null,
            null,
            null,
            true,
            null,
            null,
            null,
            List.of("후보", "후보"),
            null));
    rejected(field("a.text", "text", null, null, null, " ", null));
    // 검사를 지나는 기본값은 받는다
    KindRegistry.check(
        new KindDefinition(
            "시험 종류",
            "1",
            List.of(
                field("a.day", "date", null, null, null, "2026-02-28", null),
                field("a.st", "code", codes, null, "승인", "후보", KindInput.OMIT_KEEP)),
            null,
            null,
            null,
            null,
            null),
        "시험");
    // 줄 배열 칸의 기본값
    KindDefinition.Field line = field("l.text", "text", null, null, null, "글", null);
    KindDefinition withLine =
        new KindDefinition(
            "시험 종류",
            "1",
            List.of(),
            List.of(
                new KindDefinition.LineArray(
                    "l_lines",
                    null,
                    List.of(line),
                    new KindDefinition.LineStore("l_line", Map.of("l.text", "text"), null, null),
                    null,
                    null)),
            null,
            null,
            null,
            null);
    assertThatThrownBy(() -> KindRegistry.check(withLine, "시험"))
        .isInstanceOf(IllegalStateException.class);
  }

  // ---------------------------------------------------------------- 프로젝트 씨앗

  @Test
  void 제품_씨앗은_만들기와_같은_입력_준비를_지나야_검증을_통과한다() {
    KindDefinition.ProjectSeed seed = area.projectSeed();
    assertThat(seed).isNotNull();
    assertThat(seed.link()).isEqualTo("common_area");
    // 준비 차례(기본값 → 처음 값 → 서버가 채우는 칸의 자리 값) 뒤 검증 — 상태 후보 · 번호 자리 값
    Map<String, Object> prepared = input.forCreate(area, seed.values());
    assertThat(prepared).containsEntry("rg.status", "후보").containsEntry("rg.no", "-");
    KindValidator.validate(area, prepared);
    // 준비 없이 원본만 검증하면 필수 칸에서 걸린다 — 차례를 빼먹은 구현을 잡는다
    assertThatThrownBy(() -> KindValidator.validate(area, seed.values()))
        .isInstanceOf(MlaaException.class);
  }

  @Test
  void 어긋난_프로젝트_씨앗은_기동_거부() {
    KindDefinition.Field status =
        new KindDefinition.Field(
            "a.st",
            "code",
            true,
            List.of("후보", "승인"),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null);
    KindDefinition.Rule rule = area.rule();
    Map<String, Object> fine = Map.of("a.st", "후보");
    // 번호 규칙 없는 종류의 씨앗 — 나머지 입력은 맞게 두어 이 검사만 걸리게 한다
    refused(seeded(status, null, new KindDefinition.ProjectSeed("a", "씨앗", fine)), "번호 규칙");
    // 빈 제목 · 빈 연결 이름
    refused(seeded(status, rule, new KindDefinition.ProjectSeed("a", " ", fine)), "연결 이름 · 제목");
    refused(seeded(status, rule, new KindDefinition.ProjectSeed("", "씨앗", fine)), "연결 이름 · 제목");
    // 값이 준비 뒤에도 검증에 걸림(필수 칸 없음 · 없는 칸)
    refused(seeded(status, rule, new KindDefinition.ProjectSeed("a", "씨앗", Map.of())), "정의 검증");
    refused(
        seeded(
            status,
            rule,
            new KindDefinition.ProjectSeed("a", "씨앗", Map.of("a.st", "후보", "a.none", "x"))),
        "정의 검증");
    // 맞는 씨앗은 지난다
    KindRegistry.check(
        seeded(status, rule, new KindDefinition.ProjectSeed("a", "씨앗", Map.of("a.st", "후보"))),
        "시험");
    // 연결 이름이 종류 사이에서 겹침
    KindDefinition one =
        seeded(status, rule, new KindDefinition.ProjectSeed("겹침", "하나", Map.of("a.st", "후보")));
    assertThatThrownBy(() -> KindRegistry.checkSeedLinks(List.of(one, one)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("연결 이름이 겹친다");
    KindRegistry.checkSeedLinks(registry.all());
  }

  private static void refused(KindDefinition definition, String reason) {
    assertThatThrownBy(() -> KindRegistry.check(definition, "시험"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining(reason);
  }

  @Test
  void 씨앗은_정의를_읽은_차례와_상관없이_연결_이름_차례로_만든다() throws IOException {
    List<String> forward = seededLinks(List.of(seedKind("씨앗 종류 갑", "a"), seedKind("씨앗 종류 을", "b")));
    List<String> backward =
        seededLinks(List.of(seedKind("씨앗 종류 을", "b"), seedKind("씨앗 종류 갑", "a")));
    assertThat(forward).containsSubsequence("a", "b").isEqualTo(backward);
  }

  private static List<String> seededLinks(List<String> definitions) throws IOException {
    KindSource source =
        () ->
            definitions.stream()
                .<Resource>map(json -> new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8)))
                .toList();
    return new KindRegistry(List.of(source))
        .seeded().stream()
            .map(definition -> definition.projectSeed().link())
            .filter(link -> link.length() == 1)
            .toList();
  }

  private static String seedKind(String kind, String link) {
    return """
    {"kind":"%s","def_ver":"1",
     "rule":{"prefix":"S-","digits":2,"action":"P-REQ","approvable":false},
     "fields":[{"key":"s.st","type":"code","required":true,"values":["후보"]}],
     "project_seed":{"link":"%s","title":"씨앗","values":{"s.st":"후보"}}}
    """
        .formatted(kind, link);
  }

  private static KindDefinition seeded(
      KindDefinition.Field field, KindDefinition.Rule rule, KindDefinition.ProjectSeed seed) {
    return new KindDefinition("시험 종류", "1", List.of(field), null, rule, null, null, null, seed);
  }

  private static KindDefinition.Field field(
      String key,
      String type,
      List<String> values,
      String fill,
      String approvalOnly,
      Object defaultValue,
      String onUpdateOmit) {
    return new KindDefinition.Field(
        key,
        type,
        false,
        values,
        null,
        null,
        null,
        null,
        null,
        null,
        fill,
        approvalOnly,
        defaultValue,
        onUpdateOmit);
  }

  private static void rejected(KindDefinition.Field field) {
    KindDefinition definition =
        new KindDefinition("시험 종류", "1", List.of(field), null, null, null, null, null);
    assertThatThrownBy(() -> KindRegistry.check(definition, "시험"))
        .isInstanceOf(IllegalStateException.class);
  }

  private static void refused(ThrowingCallable call, ErrorCode code, String path) {
    assertThatThrownBy(call)
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(code);
              assertThat(e.errors())
                  .first()
                  .extracting(MlaaException.FieldIssue::field)
                  .isEqualTo(path);
            });
  }
}
