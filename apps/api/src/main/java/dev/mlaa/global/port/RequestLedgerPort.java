package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.json.JsonMapper;

/**
 * 같은 요청의 한 번 처리 — 주체 × 요청 ID마다 처음 결과 요지를 남기고, 같은 요청이 다시 오면 그 요지를 돌려준다. 업무와 같은 트랜잭션에서 부른다.
 *
 * <p>차례: {@link #begin}(처리 중이면 409 · 내용이 다르면 422 · 있으면 요지) → 권한 다시 판정 → 요지가 있으면 그것으로 응답, 없으면 업무 →
 * {@link #complete}. 업무가 실패하면 줄이 함께 되돌려져 같은 열쇠로 다시 오면 새로 판정한다.
 *
 * <p>대상은 결과에 비밀값이 없는 연산뿐이다 — 결과 요지는 ID · 버전 · 줄 열쇠 같은 칸만 담는다.
 */
public interface RequestLedgerPort {

  /**
   * 요청 열쇠와 그 요청 내용의 지문.
   *
   * @param value 요청 ID(Idempotency-Key 머리글)
   * @param operationId 연산 ID(계약)
   * @param digestHex 내용 지문(SHA-256 — 연산 · 경로 값 · 정규화한 본문)의 16진 글
   * @param status 성공 상태 코드
   */
  record Key(String value, String operationId, String digestHex, int status) {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** 내용 지문(32바이트) */
    public byte[] digest() {
      return HexFormat.of().parseHex(digestHex);
    }

    /**
     * 연산과 그 입력(경로 값 · 본문)으로 열쇠를 만든다. 본문은 읽은 값을 다시 적되 객체 칸을 이름 차례로 맞춰 — 띄어쓰기 · 칸 차례가 달라도 같은 지문이다.
     */
    public static Key of(String value, String operationId, int status, @Nullable Object... inputs) {
      List<Object> parts = new ArrayList<>();
      parts.add(operationId);
      for (Object input : inputs) {
        parts.add(input == null ? null : canonical(JSON.convertValue(input, Object.class)));
      }
      byte[] text = JSON.writeValueAsString(parts).getBytes(StandardCharsets.UTF_8);
      try {
        return new Key(
            value,
            operationId,
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text)),
            status);
      } catch (NoSuchAlgorithmException e) {
        throw new IllegalStateException(e);
      }
    }

    private static @Nullable Object canonical(@Nullable Object value) {
      if (value instanceof Map<?, ?> map) {
        Map<String, Object> sorted = new TreeMap<>();
        map.forEach((k, v) -> sorted.put(String.valueOf(k), canonical(v)));
        return sorted;
      }
      if (value instanceof List<?> list) {
        List<Object> copy = new ArrayList<>();
        list.forEach(v -> copy.add(canonical(v)));
        return copy;
      }
      return value;
    }
  }

  /**
   * 같은 주체 · 같은 열쇠의 처음 결과를 찾는다. 열쇠가 없으면 아무것도 하지 않고 없음.
   *
   * @return 처음 결과(요지에서 다시 만든 응답) — 처음 오는 요청이면 없음
   */
  <T> @Nullable T begin(CurrentAccount current, @Nullable Key key, Class<T> resultType);

  /** 처음 결과 요지를 남긴다. 열쇠가 없으면 아무것도 하지 않는다. */
  void complete(CurrentAccount current, @Nullable Key key, Object result);
}
