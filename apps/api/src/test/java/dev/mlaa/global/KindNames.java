package dev.mlaa.global;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 종류 정의에서 모은 이름(종류 이름 · 칸 키 · 줄 배열 이름 · 줄 칸 키)과 소스의 글자 리터럴 — 경계 시험 둘이 같이 쓴다 */
final class KindNames {

  static final Path MAIN = Path.of("src/main");
  static final Path JAVA = MAIN.resolve("java/dev/mlaa");
  static final Path MAPPER = MAIN.resolve("resources/mapper");
  private static final Path KINDS = MAIN.resolve("resources/kinds");
  private static final Pattern JAVA_LITERAL = Pattern.compile("\"((?:[^\"\\\\]|\\\\.)*)\"");
  private static final Pattern SQL_LITERAL = Pattern.compile("'([^']*)'");

  private KindNames() {}

  /** 이름 → 그 이름이 속한 종류 */
  static Map<String, String> fromDefinitions() {
    Map<String, String> names = new LinkedHashMap<>();
    JsonMapper json = JsonMapper.builder().build();
    for (Path file : files(KINDS, ".json")) {
      JsonNode definition = json.readTree(read(file));
      String kind = definition.path("kind").asString();
      names.put(kind, kind);
      definition.path("fields").forEach(field -> names.put(field.path("key").asString(), kind));
      for (JsonNode lines : definition.path("line_arrays")) {
        names.put(lines.path("name").asString(), kind);
        lines.path("fields").forEach(field -> names.put(field.path("key").asString(), kind));
      }
    }
    return names;
  }

  /**
   * 파일 안의 글자 리터럴 — Java는 주석 줄(*, //, /* 로 시작)을 뺀 한 줄 안의 큰따옴표 글 전체, SQL(매퍼 XML)은 작은따옴표 글.
   *
   * <p>한계(시험이 고정): Java 텍스트 블록(세 큰따옴표) 안의 글과 Java 문자열 속 SQL의 작은따옴표 글은 세지 않는다 — 큰따옴표 글 전체가 이름과 같을 때만
   * 잡는다. 이어 붙인 글 · 상수 조합 · 줄 끝 주석 뒤의 글도 못 잡는다(리뷰 몫)
   */
  static List<String> literals(Path file) {
    return literals(read(file), file.toString().endsWith(".xml"));
  }

  static List<String> literals(String text, boolean xml) {
    Pattern pattern = xml ? SQL_LITERAL : JAVA_LITERAL;
    return text.lines()
        .filter(line -> xml || !isComment(line))
        .flatMap(line -> {
          Matcher matcher = pattern.matcher(line);
          Stream.Builder<String> found = Stream.builder();
          while (matcher.find()) {
            found.add(matcher.group(1));
          }
          return found.build();
        })
        .toList();
  }

  private static boolean isComment(String line) {
    String text = line.strip();
    return text.startsWith("*") || text.startsWith("//") || text.startsWith("/*");
  }

  static List<Path> files(Path root, String suffix) {
    try (Stream<Path> walk = Files.walk(root)) {
      return walk.filter(p -> p.toString().endsWith(suffix)).sorted().toList();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  static String read(Path file) {
    try {
      return Files.readString(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** 소스 뿌리(src/main)에서 본 경로, 사이는 / */
  static String relative(Path file) {
    return MAIN.relativize(file).toString().replace('\\', '/');
  }
}
