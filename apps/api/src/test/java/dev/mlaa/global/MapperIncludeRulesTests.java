package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 매퍼 사이 의존 — 다른 이름공간의 SQL 조각 include와 결과 대응(resultMap) 참조는 모듈 검사에 안 보이므로 시험 자원
 * mapper-include-allow.json의 허용 목록과 견준다. 조각마다 사용 계약(기대는 별칭 · 만드는 별칭 · 매개변수 · 놓는 자리)을 적고, include하는
 * 문마다 기대는 별칭이 그 문(같은 파일 조각을 펼친 글)이나 함께 include한 조각에서 만들어지는지 글로 본다. 글 검사는 SQL의 실제 이름 풀이를 보장하지 않으므로
 * 조각 주인과 부르는 쪽의 실행 시험이 함께 돈다
 */
class MapperIncludeRulesTests {

  private static final String ALLOW = "mapper-include-allow.json";
  private static final Pattern NAMESPACE = Pattern.compile("<mapper\\s+namespace=\"([^\"]+)\"");
  private static final Pattern STATEMENT =
      Pattern.compile(
          "<(select|insert|update|delete|sql)\\s+id=\"([^\"]+)\"[^>]*>(.*?)</\\1>", Pattern.DOTALL);
  private static final Pattern INCLUDE = Pattern.compile("<include\\s+refid=\"([^\"]+)\"\\s*/>");
  private static final Pattern RESULT_MAP = Pattern.compile("resultMap=\"([^\"]+\\.[^\"]+)\"");

  private record Statement(String file, String namespace, String tag, String id, String body) {}

  private static JsonNode allow() throws Exception {
    try (var input = MapperIncludeRulesTests.class.getClassLoader().getResourceAsStream(ALLOW)) {
      return JsonMapper.builder().build().readTree(input);
    }
  }

  private static List<Statement> statements() {
    List<Statement> all = new ArrayList<>();
    for (Path file : KindNames.files(KindNames.MAPPER, ".xml")) {
      String xml = KindNames.read(file);
      Matcher ns = NAMESPACE.matcher(xml);
      if (!ns.find()) {
        continue;
      }
      Matcher m = STATEMENT.matcher(xml);
      while (m.find()) {
        all.add(
            new Statement(
                KindNames.relative(file), ns.group(1), m.group(1), m.group(2), m.group(3)));
      }
    }
    return all;
  }

  /** 이름공간 밖을 가리키는가 — 이름 없는 refid는 같은 파일 */
  private static boolean outside(String ref, String namespace) {
    return ref.contains(".") && !ref.substring(0, ref.lastIndexOf('.')).equals(namespace);
  }

  @Test
  void 다른_이름공간의_조각과_결과_대응_참조가_허용_목록과_같다() throws Exception {
    Map<String, Set<String>> found = new TreeMap<>();
    for (Statement s : statements()) {
      Matcher m = INCLUDE.matcher(s.body());
      while (m.find()) {
        if (outside(m.group(1), s.namespace())) {
          found.computeIfAbsent(s.file(), f -> new TreeSet<>()).add(m.group(1));
        }
      }
    }
    // 결과 대응은 문의 여는 꼬리표에 있다
    for (Path file : KindNames.files(KindNames.MAPPER, ".xml")) {
      String xml = KindNames.read(file);
      Matcher ns = NAMESPACE.matcher(xml);
      if (!ns.find()) {
        continue;
      }
      Matcher m = RESULT_MAP.matcher(xml);
      while (m.find()) {
        if (outside(m.group(1), ns.group(1))) {
          found.computeIfAbsent(KindNames.relative(file), f -> new TreeSet<>()).add(m.group(1));
        }
      }
    }
    Map<String, Set<String>> expected = new TreeMap<>();
    allow()
        .path("uses")
        .properties()
        .forEach(e -> {
          Set<String> targets = new TreeSet<>();
          e.getValue().forEach(t -> targets.add(t.asString()));
          expected.put(e.getKey(), targets);
        });
    assertThat(found).as("다른 이름공간 참조 — 더하려면 허용 목록과 모듈 표를 함께 고친다").isEqualTo(expected);
  }

  @Test
  void 허용한_조각마다_사용_계약이_있고_기대는_별칭이_문에_있다() throws Exception {
    JsonNode fragments = allow().path("fragments");
    Set<String> used = new LinkedHashSet<>();
    allow().path("uses").forEach(list -> list.forEach(t -> used.add(t.asString())));
    for (String target : used) {
      assertThat(fragments.has(target)).as("%s의 사용 계약", target).isTrue();
      assertThat(fragments.path(target).path("place").asString())
          .as("%s의 놓는 자리", target)
          .isNotBlank();
    }
    Map<String, Map<String, String>> local = new LinkedHashMap<>();
    List<Statement> all = statements();
    for (Statement s : all) {
      if (s.tag().equals("sql")) {
        local.computeIfAbsent(s.namespace(), n -> new LinkedHashMap<>()).put(s.id(), s.body());
      }
    }
    List<String> missing = new ArrayList<>();
    for (Statement s : all) {
      if (s.tag().equals("sql")) {
        continue; // 조각은 부르는 문 안에서 펼쳐 본다
      }
      String text = expand(s.body(), s.namespace(), local, 0);
      Set<String> defined = aliases(text);
      List<String> requires = new ArrayList<>();
      Matcher m = INCLUDE.matcher(text);
      while (m.find()) {
        JsonNode contract = fragments.path(m.group(1));
        if (!outside(m.group(1), s.namespace()) || contract.isMissingNode()) {
          continue;
        }
        contract.path("provides").forEach(a -> defined.add(a.asString()));
        contract.path("requires").forEach(a -> requires.add(a.asString() + " ← " + m.group(1)));
      }
      for (String need : requires) {
        if (!defined.contains(need.substring(0, need.indexOf(' ')))) {
          missing.add(s.file() + "#" + s.id() + " 별칭 " + need);
        }
      }
    }
    assertThat(missing).as("기대는 별칭이 없는 include").isEmpty();
  }

  /** 같은 이름공간의 조각 include를 그 글로 펼친다(다른 이름공간 include는 그대로 둠) */
  private static String expand(
      String body, String namespace, Map<String, Map<String, String>> local, int depth) {
    if (depth > 5) {
      return body;
    }
    Matcher m = INCLUDE.matcher(body);
    StringBuilder out = new StringBuilder();
    while (m.find()) {
      String ref = m.group(1);
      String id = ref.contains(".") ? ref.substring(ref.lastIndexOf('.') + 1) : ref;
      String own = outside(ref, namespace) ? null : local.getOrDefault(namespace, Map.of()).get(id);
      m.appendReplacement(
          out,
          Matcher.quoteReplacement(
              own == null ? m.group() : expand(own, namespace, local, depth + 1)));
    }
    m.appendTail(out);
    return out.toString();
  }

  private static final Pattern TABLE_ALIAS =
      Pattern.compile("(?:mlaa\\.\\w+|\\))\\s+(?:as\\s+)?([a-z]\\w*)\\b", Pattern.CASE_INSENSITIVE);
  private static final Pattern CTE_ALIAS = Pattern.compile("\\b([a-z]\\w*)\\s+as\\s*\\(");

  /** 글에서 만들어지는 별칭 — 표 뒤 · 괄호 뒤의 이름, WITH의 이름 */
  private static Set<String> aliases(String text) {
    Set<String> found = new LinkedHashSet<>();
    for (Pattern p : List.of(TABLE_ALIAS, CTE_ALIAS)) {
      Matcher m = p.matcher(text);
      while (m.find()) {
        found.add(m.group(1));
      }
    }
    return found;
  }
}
