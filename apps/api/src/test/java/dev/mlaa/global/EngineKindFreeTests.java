package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * 기록 엔진은 종류를 모른다 — 엔진의 Java 글자 리터럴과 엔진 매퍼의 SQL 글에 종류 정의의 이름(종류 이름 · 칸 키 · 줄 배열 이름)이 없다. 이름 있는 예외는
 * 하나: 모든 기록 응답의 수용 기준 줄 수(aci_line_count)를 계약이 묶어 RecordDtos가 aci_lines를 안다. 예외 목록이 늘면 실패한다. 이어 붙인
 * 글 · 상수 조합은 못 잡는다(리뷰 몫)
 */
class EngineKindFreeTests {

  /** 이름 있는 예외 — 파일 → 이름 */
  private static final List<String> ALLOWED =
      List.of("java/dev/mlaa/foundation/records/dto/RecordDtos.java aci_lines");

  @Test
  void 기록_엔진에_종류_이름이_없다() {
    Map<String, String> names = KindNames.fromDefinitions();
    List<String> found = new ArrayList<>();
    Stream.concat(
            KindNames.files(KindNames.JAVA.resolve("foundation/records"), ".java").stream(),
            KindNames.files(KindNames.MAPPER.resolve("records"), ".xml").stream())
        .forEach((Path file) ->
            KindNames.literals(file).stream()
                .filter(names::containsKey)
                .distinct()
                .forEach(name -> found.add(KindNames.relative(file) + " " + name)));
    assertThat(found).as("엔진 안의 종류 이름(예외 %s)", ALLOWED).containsExactlyElementsOf(ALLOWED);
  }
}
