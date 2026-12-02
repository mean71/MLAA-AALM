package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** XML의 형식 참조는 바이트코드 의존 분석에 잡히지 않으므로 함께 검사한다. */
class MapperXmlRulesTests {
  @Test
  void 매퍼_XML의_값_형식은_도메인이나_전역에만_둔다() throws Exception {
    Pattern types =
        Pattern.compile("(?:type|resultType|parameterType|javaType)=\"(dev\\.mlaa\\.[^\"]+)\"");
    try (var files = Files.walk(Path.of("src/main/resources/mapper"))) {
      for (Path file : files.filter(p -> p.toString().endsWith(".xml")).toList()) {
        var matches = types.matcher(Files.readString(file));
        while (matches.find()) {
          String type = matches.group(1);
          assertThat(type)
              .as("%s: %s", file, type)
              .matches("dev\\.mlaa\\.(?:global\\..+|.+\\.domain\\..+)");
        }
      }
    }
  }
}
