package dev.mlaa.foundation.changerequest.domain;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.global.port.ImpactPreviewPort.Row;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 영향 지문 — 줄 차례와 무관하고, 영향 기록의 판은 넣지 않으며, 원인 기록이 바뀌면 달라진다. 정규 글과 해시는 고정 값이다. */
class ImpactFingerprintTests {

  private static final UUID CAUSE = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID HIGH = UUID.fromString("80000000-0000-7000-8000-000000000002");
  private static final UUID FROM_A = UUID.fromString("00000000-0000-7000-8000-00000000000a");
  private static final UUID FROM_B = UUID.fromString("00000000-0000-7000-8000-00000000000b");

  private static final ImpactFingerprint.Line A =
      new ImpactFingerprint.Line(CAUSE, 2, FROM_A, "근거", null, null);
  private static final ImpactFingerprint.Line B =
      new ImpactFingerprint.Line(CAUSE, 2, FROM_B, "만족", "3", "7");
  private static final ImpactFingerprint.Line C =
      new ImpactFingerprint.Line(HIGH, 4, FROM_A, "관련", "1\"x", null);
  private static final List<ImpactFingerprint.Target> TARGETS =
      List.of(new ImpactFingerprint.Target(HIGH, 4), new ImpactFingerprint.Target(CAUSE, 2));

  @Test
  void 줄_차례가_달라도_지문은_같다() {
    assertThat(ImpactFingerprint.of(List.of(C, B, A), TARGETS))
        .isEqualTo(ImpactFingerprint.of(List.of(A, C, B), TARGETS.reversed()))
        .matches("^[0-9a-f]{64}$");
  }

  @Test
  void UUID는_부호_없는_16바이트_차례로_정렬한다() {
    // 맨 앞 비트가 켜진 UUID는 부호 있는 비교(UUID.compareTo)에서는 앞이지만, 바이트 차례에서는 뒤다
    assertThat(HIGH.compareTo(CAUSE)).isNegative();
    assertThat(ImpactFingerprint.compareUuid(HIGH, CAUSE)).isPositive();
    String canonical = ImpactFingerprint.canonical(List.of(C, A), TARGETS);
    assertThat(canonical.indexOf(CAUSE.toString())).isLessThan(canonical.indexOf(HIGH.toString()));
    // 글은 코드 포인트 차례 — 보조 평면 글자(U+1F600)는 UTF-16 단위로는 U+FF5E보다 앞이지만 코드 포인트로는 뒤다
    assertThat("😀".compareTo("～")).isNegative();
    assertThat(ImpactFingerprint.compareText("😀", "～")).isPositive();
  }

  @Test
  void 영향_기록의_판만_다르면_지문이_같다() {
    Row before = new Row(CAUSE, 2, FROM_A, 3, "근거", null, null, false);
    Row draftSaved = new Row(CAUSE, 2, FROM_A, 4, "근거", null, null, false);
    assertThat(ImpactFingerprint.of(List.of(ImpactFingerprint.line(before)), TARGETS))
        .isEqualTo(ImpactFingerprint.of(List.of(ImpactFingerprint.line(draftSaved)), TARGETS));
  }

  @Test
  void 같은_출발_종류가_다른_대상을_가리키면_지문이_다르다() {
    ImpactFingerprint.Line moved = new ImpactFingerprint.Line(HIGH, 4, FROM_A, "근거", null, null);
    assertThat(ImpactFingerprint.of(List.of(A), TARGETS))
        .isNotEqualTo(ImpactFingerprint.of(List.of(moved), TARGETS));
  }

  @Test
  void 정규_글과_해시는_고정_값이다() {
    assertThat(ImpactFingerprint.canonical(List.of(C, B, A), TARGETS))
        .isEqualTo(
            "{\"rows\":[[\"00000000-0000-7000-8000-000000000001\",2,"
                + "\"00000000-0000-7000-8000-00000000000a\",\"근거\",null,null],"
                + "[\"00000000-0000-7000-8000-000000000001\",2,"
                + "\"00000000-0000-7000-8000-00000000000b\",\"만족\",\"3\",\"7\"],"
                + "[\"80000000-0000-7000-8000-000000000002\",4,"
                + "\"00000000-0000-7000-8000-00000000000a\",\"관련\",\"1\\\"x\",null]],"
                + "\"targets\":[[\"00000000-0000-7000-8000-000000000001\",2],"
                + "[\"80000000-0000-7000-8000-000000000002\",4]]}");
    // 같은 글을 표준 도구(파이썬 hashlib.sha256)로 따로 계산한 값
    assertThat(ImpactFingerprint.of(List.of(C, B, A), TARGETS))
        .isEqualTo("2815ee75092e57ecd51e168f40ca38f25b4a859a2494e64fe3f3e8cc65e8ae30");
  }
}
