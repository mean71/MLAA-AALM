package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 종류 리터럴 고정 목록 — 요구 이동의 회귀선: 요구 · 요구사항 문서 종류의 이름(종류 이름 · 칸 키 · 줄 배열 이름)이 주인 모듈(요구) 밖 파일에 (파일,
 * 리터럴)마다 몇 번 나오는지를 시험 자원 kind-literal-ledger.json과 견준다. 다른 종류는 주인을 적지 않아 세지 않는다. 늘면 실패(새 손 코드), 줄면
 * 목록도 줄이라고 실패한다. 구현 조각 규칙 「늘어나는 수를 시험에 고정하지 않는다」의 예외 — 일부러 묶는 장치이고, 자리를 더하는 것은 리뷰 대상이다. 없앤
 * 종류(removed)의 이름도 계속 센다. DB 이전 파일은 고치지 않는 이력이라 보지 않는다. 문자열 검사의 한계는 KindNames.literals
 */
class KindLiteralLedgerTests {

  private static final String LEDGER = "kind-literal-ledger.json";

  @Test
  void 주인_모듈_밖의_종류_리터럴이_고정_목록과_같다() throws Exception {
    JsonNode ledger;
    try (var input = getClass().getClassLoader().getResourceAsStream(LEDGER)) {
      ledger = JsonMapper.builder().build().readTree(input);
    }
    Map<String, String> owners = new LinkedHashMap<>();
    ledger
        .path("owners")
        .properties()
        .forEach(e -> owners.put(e.getKey(), e.getValue().asString()));
    Map<String, String> names = new LinkedHashMap<>();
    KindNames.fromDefinitions()
        .forEach((name, kind) -> {
          if (owners.containsKey(kind)) {
            names.put(name, kind);
          }
        });
    ledger
        .path("removed")
        .properties()
        .forEach(e -> e.getValue().forEach(name -> names.put(name.asString(), e.getKey())));
    assertThat(owners.keySet()).as("주인이 적힌 종류는 정의가 있거나 없앤 종류").allMatch(names::containsValue);

    Map<String, Map<String, Integer>> counted = new TreeMap<>();
    Stream.concat(
            KindNames.files(KindNames.JAVA, ".java").stream(),
            KindNames.files(KindNames.MAPPER, ".xml").stream())
        .forEach((Path file) -> {
          String path = KindNames.relative(file);
          for (String literal : KindNames.literals(file)) {
            String kind = names.get(literal);
            if (kind != null && !owned(path, owners.get(kind))) {
              counted.computeIfAbsent(path, p -> new TreeMap<>()).merge(literal, 1, Integer::sum);
            }
          }
        });
    Map<String, Map<String, Integer>> expected = new TreeMap<>();
    ledger
        .path("outside")
        .properties()
        .forEach(e -> {
          Map<String, Integer> byLiteral = new TreeMap<>();
          e.getValue().properties().forEach(l -> byLiteral.put(l.getKey(), l.getValue().asInt()));
          expected.put(e.getKey(), byLiteral);
        });
    assertThat(counted).as("주인 밖 (파일, 리터럴) 수 — 늘었으면 손 코드를, 줄었으면 목록을 고친다").isEqualTo(expected);
  }

  @Test
  void 텍스트_블록과_문자열_속_SQL의_리터럴은_세지_않는다() {
    String sample =
        "String a = \"\"\"\n    where kind = '요구'\n    \"\"\";\n"
            + "String b = \"where kind = '요구'\";\n"
            + "String c = \"요구\";\n";
    assertThat(KindNames.literals(sample, false)).containsOnlyOnce("요구");
  }

  /**
   * 모듈 ID(예: planning.requirement)의 자리 — Java alm/planning/requirement/**, 매퍼
   * mapper/planning/requirement/**
   */
  private static boolean owned(String path, String module) {
    String folder = module.replace('.', '/');
    return path.startsWith("java/dev/mlaa/alm/" + folder + "/")
        || path.startsWith("java/dev/mlaa/" + folder + "/")
        || path.startsWith("resources/mapper/" + folder + "/");
  }
}
