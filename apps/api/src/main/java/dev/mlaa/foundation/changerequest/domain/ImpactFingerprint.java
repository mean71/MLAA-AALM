package dev.mlaa.foundation.changerequest.domain;

import dev.mlaa.global.port.ImpactPreviewPort;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 영향 지문 — 생길 재확인 줄과 대상 새 판을 정규 JSON으로 적어 SHA-256으로 줄인 값.
 *
 * <p>꼴: {@code
 * {"rows":[[cause_id,cause_ver,from_id,kind,from_item,to_item],…],"targets":[[record_id,new_version],…]}},
 * 공백 없음, UTF-8, UUID는 소문자 하이픈 꼴. 줄은 칸 차례로 비교해 정렬한다 — UUID는 16바이트 부호 없는 차례, 정수는 수, 글은 유니코드 코드 포인트
 * 차례, 빈 값은 맨 앞. DB 정렬 규칙 · 언어 설정에 기대지 않는다. 출발 기록의 판은 넣지 않는다(영향 기록에 초안을 저장해도 지문이 그대로).
 */
public final class ImpactFingerprint {

  private ImpactFingerprint() {}

  /**
   * 지문 줄 — 생길 재확인 하나.
   *
   * @param causeId 가리킨 대상 기록
   * @param causeVersion 대상의 새 판
   * @param fromId 영향 기록
   * @param kind 링크 종류
   * @param fromItem 출발 줄 ID(글)
   * @param toItem 상대 줄 ID(글)
   */
  public record Line(
      UUID causeId,
      int causeVersion,
      UUID fromId,
      String kind,
      @Nullable String fromItem,
      @Nullable String toItem) {}

  /**
   * 대상 줄.
   *
   * @param recordId 대상 기록
   * @param newVersion 반영하면 생길 새 판
   */
  public record Target(UUID recordId, int newVersion) {}

  private static final Comparator<Line> LINES =
      Comparator.comparing(Line::causeId, ImpactFingerprint::compareUuid)
          .thenComparingInt(Line::causeVersion)
          .thenComparing(Line::fromId, ImpactFingerprint::compareUuid)
          .thenComparing(Line::kind, ImpactFingerprint::compareText)
          .thenComparing(Line::fromItem, ImpactFingerprint::compareNullableText)
          .thenComparing(Line::toItem, ImpactFingerprint::compareNullableText);

  private static final Comparator<Target> TARGETS =
      Comparator.comparing(Target::recordId, ImpactFingerprint::compareUuid)
          .thenComparingInt(Target::newVersion);

  /** 계획 줄의 지문 줄 — 영향 기록의 판 · 이미 열림 표지는 버린다 */
  public static Line line(ImpactPreviewPort.Row row) {
    return new Line(
        row.causeId(), row.causeVersion(), row.fromId(), row.kind(), row.fromItem(), row.toItem());
  }

  /** 지문(소문자 16진 64자) */
  public static String of(Collection<Line> lines, Collection<Target> targets) {
    try {
      byte[] digest =
          MessageDigest.getInstance("SHA-256")
              .digest(canonical(lines, targets).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256을 쓸 수 없다", e);
    }
  }

  /** 정규 JSON 글 */
  public static String canonical(Collection<Line> lines, Collection<Target> targets) {
    List<Line> sortedLines = new ArrayList<>(lines);
    sortedLines.sort(LINES);
    List<Target> sortedTargets = new ArrayList<>(targets);
    sortedTargets.sort(TARGETS);
    StringBuilder out = new StringBuilder("{\"rows\":[");
    for (int i = 0; i < sortedLines.size(); i++) {
      Line line = sortedLines.get(i);
      if (i > 0) {
        out.append(',');
      }
      out.append('[');
      text(out, line.causeId().toString());
      out.append(',').append(line.causeVersion()).append(',');
      text(out, line.fromId().toString());
      out.append(',');
      text(out, line.kind());
      out.append(',');
      text(out, line.fromItem());
      out.append(',');
      text(out, line.toItem());
      out.append(']');
    }
    out.append("],\"targets\":[");
    for (int i = 0; i < sortedTargets.size(); i++) {
      Target target = sortedTargets.get(i);
      if (i > 0) {
        out.append(',');
      }
      out.append('[');
      text(out, target.recordId().toString());
      out.append(',').append(target.newVersion()).append(']');
    }
    return out.append("]}").toString();
  }

  /** JSON 글 — 따옴표 · 역빗금은 앞에 역빗금, 제어 문자(U+0000 ~ U+001F)는 \\u00xx(소문자), 그 밖은 그대로 */
  private static void text(StringBuilder out, @Nullable String value) {
    if (value == null) {
      out.append("null");
      return;
    }
    out.append('"');
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c == '"' || c == '\\') {
        out.append('\\').append(c);
      } else if (c < 0x20) {
        out.append(String.format("\\u%04x", (int) c));
      } else {
        out.append(c);
      }
    }
    out.append('"');
  }

  /** UUID의 16바이트를 부호 없이 앞에서부터 비교한다({@link UUID#compareTo}는 부호 있는 비교라 다르다) */
  static int compareUuid(UUID a, UUID b) {
    int high = Long.compareUnsigned(a.getMostSignificantBits(), b.getMostSignificantBits());
    return high != 0
        ? high
        : Long.compareUnsigned(a.getLeastSignificantBits(), b.getLeastSignificantBits());
  }

  /** 유니코드 코드 포인트 차례({@link String#compareTo}는 UTF-16 단위 차례라 보조 평면 글자에서 다르다) */
  static int compareText(String a, String b) {
    int i = 0;
    int j = 0;
    while (i < a.length() && j < b.length()) {
      int x = a.codePointAt(i);
      int y = b.codePointAt(j);
      if (x != y) {
        return Integer.compare(x, y);
      }
      i += Character.charCount(x);
      j += Character.charCount(y);
    }
    return Integer.compare(a.length() - i, b.length() - j);
  }

  private static int compareNullableText(@Nullable String a, @Nullable String b) {
    if (a == null || b == null) {
      return a == null ? (b == null ? 0 : -1) : 1;
    }
    return compareText(a, b);
  }
}
