package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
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
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 매퍼 사이 의존 — 다른 이름공간의 SQL 조각 include와 결과 대응 참조(문의 resultMap, 결과 대응의 extends, association ·
 * collection의 resultMap)는 모듈 검사에 안 보이므로 시험 자원 mapper-include-allow.json의 허용 목록과 견준다. XML 파서로 요소 ·
 * 속성을 읽어(외부 엔티티 · DTD 읽기 끔) 주석 안의 꼬리표는 세지 않는다. 조각마다 사용 계약(기대는 별칭 · 만드는 별칭 · 매개변수 · 놓는 자리)을 적고,
 * include하는 문마다 기대는 별칭이 그 문(같은 이름공간 조각을 펼친 글)이나 함께 include한 조각에서 만들어지는지 글로 본다. 글 검사는 SQL의 실제 이름 풀이를
 * 보장하지 않으므로 조각 주인과 부르는 쪽의 실행 시험이 함께 돈다
 */
class MapperIncludeRulesTests {

  private static final String ALLOW = "mapper-include-allow.json";
  private static final Set<String> STATEMENTS =
      Set.of("select", "insert", "update", "delete", "sql");

  /** 매퍼 파일 하나 — 이름공간, 문(꼬리표 · id → 요소), 결과 대응 id */
  record Mapper(
      String file,
      String namespace,
      Element root,
      Map<String, Element> statements,
      Set<String> resultMaps) {}

  static Mapper parse(String file, InputStream input) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
    factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    factory.setValidating(false);
    factory.setIgnoringComments(true);
    DocumentBuilder builder = factory.newDocumentBuilder();
    Document document = builder.parse(input);
    Element root = document.getDocumentElement();
    Map<String, Element> statements = new LinkedHashMap<>();
    Set<String> resultMaps = new LinkedHashSet<>();
    for (Element child : children(root)) {
      if (STATEMENTS.contains(child.getTagName()) && child.hasAttribute("id")) {
        statements.put(child.getAttribute("id"), child);
      } else if (child.getTagName().equals("resultMap") && child.hasAttribute("id")) {
        resultMaps.add(child.getAttribute("id"));
      }
    }
    return new Mapper(file, root.getAttribute("namespace"), root, statements, resultMaps);
  }

  /** 다른 이름공간을 가리키는 참조 — include의 refid, 어느 요소든 resultMap · 결과 대응의 extends */
  static Set<String> outsideReferences(Mapper mapper) {
    Set<String> found = new TreeSet<>();
    collect(mapper.root(), mapper.namespace(), found);
    return found;
  }

  private static void collect(Element element, String namespace, Set<String> found) {
    List<String> refs = new ArrayList<>();
    if (element.getTagName().equals("include")) {
      refs.add(element.getAttribute("refid"));
    }
    if (element.hasAttribute("resultMap")) {
      for (String ref : element.getAttribute("resultMap").split(",", -1)) {
        refs.add(ref.strip());
      }
    }
    if (element.getTagName().equals("resultMap") && element.hasAttribute("extends")) {
      refs.add(element.getAttribute("extends"));
    }
    for (String ref : refs) {
      if (outside(ref, namespace)) {
        found.add(ref);
      }
    }
    for (Element child : children(element)) {
      collect(child, namespace, found);
    }
  }

  private static List<Element> children(Node node) {
    List<Element> out = new ArrayList<>();
    NodeList list = node.getChildNodes();
    for (int i = 0; i < list.getLength(); i++) {
      if (list.item(i) instanceof Element e) {
        out.add(e);
      }
    }
    return out;
  }

  /** 이름공간 밖을 가리키는가 — 점 없는 이름은 같은 파일 */
  private static boolean outside(String ref, String namespace) {
    return ref.contains(".") && !ref.substring(0, ref.lastIndexOf('.')).equals(namespace);
  }

  private static JsonNode allow() throws Exception {
    try (var input = MapperIncludeRulesTests.class.getClassLoader().getResourceAsStream(ALLOW)) {
      return JsonMapper.builder().build().readTree(input);
    }
  }

  private static List<Mapper> mappers() throws Exception {
    List<Mapper> all = new ArrayList<>();
    for (Path file : KindNames.files(KindNames.MAPPER, ".xml")) {
      try (InputStream input = Files.newInputStream(file)) {
        Mapper mapper = parse(KindNames.relative(file), input);
        if (!mapper.namespace().isBlank()) {
          all.add(mapper);
        }
      }
    }
    return all;
  }

  @Test
  void 다른_이름공간의_조각과_결과_대응_참조가_허용_목록과_같다() throws Exception {
    Map<String, Set<String>> found = new TreeMap<>();
    for (Mapper mapper : mappers()) {
      Set<String> refs = outsideReferences(mapper);
      if (!refs.isEmpty()) {
        found.put(mapper.file(), refs);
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
  void 허용한_조각마다_사용_계약이_있고_만드는_별칭은_조각_글에_있다() throws Exception {
    JsonNode fragments = allow().path("fragments");
    Map<String, Mapper> byNamespace = new LinkedHashMap<>();
    for (Mapper mapper : mappers()) {
      byNamespace.put(mapper.namespace(), mapper);
    }
    Set<String> used = new LinkedHashSet<>();
    allow().path("uses").forEach(list -> list.forEach(t -> used.add(t.asString())));
    List<String> wrong = new ArrayList<>();
    for (String target : used) {
      JsonNode contract = fragments.path(target);
      for (String field : List.of("requires", "provides", "params")) {
        if (!contract.path(field).isArray()) {
          wrong.add(target + " 계약에 " + field + " 목록 없음");
        }
      }
      if (contract.path("place").asString("").isBlank()) {
        wrong.add(target + " 계약에 놓는 자리 없음");
      }
      Mapper owner = byNamespace.get(target.substring(0, target.lastIndexOf('.')));
      String id = target.substring(target.lastIndexOf('.') + 1);
      Element fragment = owner == null ? null : owner.statements().get(id);
      if (fragment == null && (owner == null || !owner.resultMaps().contains(id))) {
        wrong.add(target + " 대상이 없음");
        continue;
      }
      if (fragment != null) {
        Set<String> made = aliases(text(fragment, owner, byNamespace, 0));
        contract
            .path("provides")
            .forEach(a -> {
              if (!made.contains(a.asString())) {
                wrong.add(target + " 만든다는 별칭 " + a.asString() + "이 조각 글에 없음");
              }
            });
      }
    }
    assertThat(wrong).isEmpty();
  }

  @Test
  void include하는_문에_기대는_별칭이_있다() throws Exception {
    JsonNode fragments = allow().path("fragments");
    Map<String, Mapper> byNamespace = new LinkedHashMap<>();
    for (Mapper mapper : mappers()) {
      byNamespace.put(mapper.namespace(), mapper);
    }
    List<String> missing = new ArrayList<>();
    for (Mapper mapper : byNamespace.values()) {
      for (Element statement : mapper.statements().values()) {
        if (statement.getTagName().equals("sql")) {
          continue; // 조각은 부르는 문 안에서 펼쳐 본다
        }
        String text = text(statement, mapper, byNamespace, 0);
        Set<String> defined = aliases(text);
        List<String[]> requires = new ArrayList<>();
        Matcher m = OUTSIDE_MARK.matcher(text);
        while (m.find()) {
          JsonNode contract = fragments.path(m.group(1));
          contract.path("provides").forEach(a -> defined.add(a.asString()));
          contract
              .path("requires")
              .forEach(a -> requires.add(new String[] {a.asString(), m.group(1)}));
        }
        for (String[] need : requires) {
          if (!defined.contains(need[0])) {
            missing.add(
                mapper.file()
                    + "#"
                    + statement.getAttribute("id")
                    + " 별칭 "
                    + need[0]
                    + " ← "
                    + need[1]);
          }
        }
      }
    }
    assertThat(missing).as("기대는 별칭이 없는 include").isEmpty();
  }

  private static final Pattern OUTSIDE_MARK = Pattern.compile("\\{바깥 조각 ([^}]+)}");

  /** 요소의 글 — 같은 이름공간 조각은 펼치고, 바깥 조각은 표지로 남긴다 */
  private static String text(Element element, Mapper mapper, Map<String, Mapper> all, int depth) {
    StringBuilder out = new StringBuilder();
    NodeList list = element.getChildNodes();
    for (int i = 0; i < list.getLength(); i++) {
      Node node = list.item(i);
      if (node instanceof Element child) {
        if (child.getTagName().equals("include")) {
          String ref = child.getAttribute("refid");
          if (outside(ref, mapper.namespace())) {
            out.append(" {바깥 조각 ").append(ref).append("} ");
          } else if (depth < 5) {
            String id = ref.contains(".") ? ref.substring(ref.lastIndexOf('.') + 1) : ref;
            Element own = mapper.statements().get(id);
            if (own != null) {
              out.append(' ').append(text(own, mapper, all, depth + 1)).append(' ');
            }
          }
        } else {
          out.append(' ').append(text(child, mapper, all, depth)).append(' ');
        }
      } else if (node.getNodeType() == Node.TEXT_NODE
          || node.getNodeType() == Node.CDATA_SECTION_NODE) {
        out.append(node.getNodeValue());
      }
    }
    return out.toString();
  }

  private static final Pattern TABLE_ALIAS =
      Pattern.compile("(?:mlaa\\.\\w+|\\))\\s+(?:as\\s+)?([a-z]\\w*)\\b", Pattern.CASE_INSENSITIVE);
  private static final Pattern CTE_ALIAS =
      Pattern.compile("\\b([a-z]\\w*)\\s+as\\s*\\(", Pattern.CASE_INSENSITIVE);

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

  @Test
  void 표본_대문자_AS로_만든_별칭도_읽는다() {
    assertThat(aliases("WITH w AS (select 1), s As(select 2) select * FROM mlaa.record AS r"))
        .contains("w", "s", "r");
  }

  // ---------------------------------------------------------------- 놓치기 쉬운 꼴을 고정하는 표본

  private static Set<String> sample(String body) throws Exception {
    String xml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "https://mybatis.org/dtd/mybatis-3-mapper.dtd">
        <mapper namespace='a.Own'>
        %s
        </mapper>
        """
            .formatted(body);
    return outsideReferences(
        parse("표본", new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8))));
  }

  @Test
  void 표본_닫는_꼬리표가_따로_있는_include() throws Exception {
    assertThat(sample("<select id=\"s\"><include refid=\"b.Other.x\"></include></select>"))
        .containsExactly("b.Other.x");
  }

  @Test
  void 표본_등호_둘레에_빈칸이_있는_refid() throws Exception {
    assertThat(sample("<select id=\"s\"><include refid = \"b.Other.x\" /></select>"))
        .containsExactly("b.Other.x");
  }

  @Test
  void 표본_id가_첫_속성이_아닌_문() throws Exception {
    assertThat(
            sample("<select resultType=\"int\" id=\"s\"><include refid=\"b.Other.x\"/></select>"))
        .containsExactly("b.Other.x");
  }

  @Test
  void 표본_작은따옴표_이름공간과_같은_이름공간_참조() throws Exception {
    assertThat(
            sample("<select id=\"s\"><include refid=\"a.Own.x\"/><include refid=\"y\"/></select>"))
        .isEmpty();
  }

  @Test
  void 표본_주석_안의_include는_세지_않는다() throws Exception {
    assertThat(sample("<select id=\"s\"><!-- <include refid=\"b.Other.x\"/> --> select 1</select>"))
        .isEmpty();
  }

  @Test
  void 표본_결과_대응의_extends와_association_collection_참조() throws Exception {
    assertThat(
            sample(
                """
                <resultMap id="m" type="int" extends="b.Other.base">
                  <association property="p" resultMap="b.Other.one"/>
                  <collection property="q" resultMap="c.Third.many"/>
                </resultMap>
                <select id="s" resultMap="b.Other.row">select 1</select>
                """))
        .containsExactly("b.Other.base", "b.Other.one", "b.Other.row", "c.Third.many");
  }
}
