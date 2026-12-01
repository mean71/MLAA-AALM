package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.testing.LocalSentMail;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * 로컬 보낸 메일 보기의 경계 — 운영 · 시험 환경에는 없어야 한다.
 *
 * <p>Docker 없이 돈다. 켜졌을 때의 동작은 LocalSentMailIntegrationTests가 본다.
 */
class LocalSentMailTests {

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner().withUserConfiguration(LocalSentMail.class);

  @Test
  void 앱_소스에는_보낸_메일_경로가_없다() throws IOException {
    List<Path> hits;
    try (Stream<Path> files = Files.walk(Path.of("src/main"))) {
      hits =
          files
              .filter(Files::isRegularFile)
              .filter(
                  file -> read(file).contains("/api/dev") || read(file).contains("LocalSentMail"))
              .toList();
    }
    assertThat(hits).as("실행 jar에 들어가는 소스").isEmpty();
  }

  @Test
  void 운영_프로필에서는_켜지지_않는다() {
    runner
        .withPropertyValues("spring.profiles.active=prod", "mlaa.mail.mode=log")
        .run(context -> assertThat(context).doesNotHaveBean(LocalSentMail.Box.class));
  }

  @Test
  void 시험_환경_프로필에서는_켜지지_않는다() {
    runner
        .withPropertyValues("spring.profiles.active=test", "mlaa.mail.mode=log")
        .run(context -> assertThat(context).doesNotHaveBean(LocalSentMail.Box.class));
  }

  @Test
  void 실제_발송_방식이면_로컬이라도_켜지지_않는다() {
    runner
        .withPropertyValues("spring.profiles.active=local", "mlaa.mail.mode=ses")
        .run(context -> assertThat(context).doesNotHaveBean(LocalSentMail.Box.class));
  }

  @Test
  void 프로필을_정하지_않으면_켜지지_않는다() {
    runner
        .withPropertyValues("mlaa.mail.mode=log")
        .run(context -> assertThat(context).doesNotHaveBean(LocalSentMail.Box.class));
  }

  private static String read(Path file) {
    try {
      return Files.readString(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      // 글이 아닌 파일 — 바이트 그대로 본다
      try {
        return new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1);
      } catch (IOException again) {
        throw new IllegalStateException(again);
      }
    }
  }
}
