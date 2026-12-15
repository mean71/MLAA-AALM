package dev.mlaa.foundation.audit.service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 감사 근거(고정 키와 ID로 저장한 글)를 사람이 읽는 말로 바꾼다. 저장한 값은 그대로 두고 보일 때만 바꾼다.
 *
 * <p>모르는 키와 ID는 내지 않는다 — 새 키를 더하면 여기에 말을 함께 더한다. 로그인한 사람의 세션이라는 것만 담긴 근거는 보일 말이 없다.
 */
final class AuditBasisText {

  private static final Pattern GRANT = Pattern.compile("(?:^|;)할당=([0-9a-fA-F-]{36});역할판=(\\d+)");

  private static final Map<String, String> FIXED =
      Map.ofEntries(
          Map.entry("주체=서버", "서버 처리"),
          Map.entry("주체=프로젝트 연결", "에이전트 연결"),
          Map.entry("처리=휴지통으로", "휴지통으로"),
          Map.entry("처리=휴지통에서 꺼냄", "휴지통에서 꺼냄"),
          Map.entry("처리=의존 잇기", "의존 잇기"),
          Map.entry("처리=의존 끊기", "의존 끊기"),
          Map.entry("역할=만들기", "역할 만들기"),
          Map.entry("역할=새 버전", "역할 새 버전"),
          Map.entry("역할=보관", "역할 보관"),
          Map.entry("역할=되살리기", "역할 되살리기"),
          Map.entry("자기 권한 넓힘=자기 계정", "자기 계정이 가진 역할을 넓힘"),
          Map.entry("자기 권한 넓힘=같은 사람의 다른 계정", "같은 사람의 다른 계정이 가진 역할을 넓힘"),
          Map.entry("내보내기=프로젝트 전체", "프로젝트 전체 내보내기"));

  private AuditBasisText() {}

  /** 근거에 든 역할 할당 — 역할 이름을 한 번에 읽으려고 */
  static Optional<GrantRef> grant(@Nullable String basis) {
    if (basis == null) {
      return Optional.empty();
    }
    Matcher found = GRANT.matcher(basis);
    return found.find()
        ? Optional.of(
            new GrantRef(UUID.fromString(found.group(1)), Integer.parseInt(found.group(2))))
        : Optional.empty();
  }

  /**
   * @param roleName 할당과 판정 때의 역할 버전으로 역할 이름을 찾는다 — 모르면 없음
   */
  static @Nullable String of(
      @Nullable String basis, BiFunction<UUID, Integer, @Nullable String> roleName) {
    if (basis == null) {
      return null;
    }
    List<String> words = new ArrayList<>();
    Map<String, String> pairs = new HashMap<>();
    for (String part : basis.split(";", -1)) {
      int at = part.indexOf('=');
      if (at > 0) {
        pairs.put(part.substring(0, at), part.substring(at + 1));
      }
      String fixed = FIXED.get(part);
      if (fixed != null) {
        words.add(fixed);
      } else if (part.startsWith("할당=")) {
        String name = grant(basis).map(ref -> roleName.apply(ref.id(), ref.version())).orElse(null);
        words.add(name == null ? "받은 역할" : "「" + name + "」 역할");
      } else if (part.startsWith("직접허용=")) {
        words.add("직접 켠 권한");
      } else if (part.startsWith("승인=") && !part.equals("승인=없음")) {
        words.add("패스키 승인");
      } else if (part.startsWith("줄=") && pairs.containsKey("내보내기")) {
        words.add(part.substring(at + 1) + "줄");
      } else if (part.startsWith("되돌린 버전=")) {
        words.add("버전 " + part.substring(at + 1) + "(으)로 되돌림");
      } else if (part.startsWith("설치 명령")) {
        words.add("설치 명령");
      }
    }
    return words.isEmpty() ? null : String.join(" · ", words);
  }

  record GrantRef(UUID id, int version) {}
}
