package dev.mlaa.global;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * 계정 직접 허용 표에 넣는 길은 서비스 하나다.
 *
 * <p>같은 받는 계정 · 행위 · 범위의 켜진 줄이 하나라는 규칙은 DB 제약으로 걸 수 없다(끔이 다른 표라 부분 유일 색인이 안 된다). 넣기 전에 받는 계정 줄을 잡고
 * 켜진 줄을 다시 읽는 그 서비스만 넣어야 규칙이 지켜진다 — 다른 자리에서 매퍼를 부르거나 그 표에 넣는 SQL을 쓰면 이 시험이 멈춘다.
 */
class DirectGrantWriteRulesTests {

  private static final String MAPPER = "dev.mlaa.foundation.permission.mapper.DirectGrantMapper";
  private static final String SERVICE = "dev.mlaa.foundation.permission.service.DirectGrantService";

  @Test
  void 직접_허용_매퍼는_직접_허용_서비스만_부른다() {
    noClasses()
        .that()
        .doNotHaveFullyQualifiedName(SERVICE)
        .and()
        .doNotHaveFullyQualifiedName(MAPPER)
        .and()
        .haveSimpleNameNotEndingWith("Tests")
        .should()
        .dependOnClassesThat()
        .haveFullyQualifiedName(MAPPER)
        .check(LayerRulesTests.CLASSES);
  }

  @Test
  void 직접_허용_표에_넣는_SQL은_직접_허용_매퍼에만_있다() throws Exception {
    try (var files = Files.walk(Path.of("src/main/resources/mapper"))) {
      List<String> writers =
          files
              .filter(file -> file.toString().endsWith(".xml"))
              .filter(file -> {
                try {
                  return Files.readString(file)
                      .toLowerCase(java.util.Locale.ROOT)
                      .matches("(?s).*insert\\s+into\\s+mlaa\\.account_action_grant.*");
                } catch (java.io.IOException e) {
                  throw new java.io.UncheckedIOException(e);
                }
              })
              .map(file -> file.getFileName().toString())
              .toList();
      assertThat(writers).containsExactly("DirectGrantMapper.xml");
    }
  }
}
