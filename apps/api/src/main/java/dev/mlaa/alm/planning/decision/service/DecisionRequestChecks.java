package dev.mlaa.alm.planning.decision.service;

import dev.mlaa.alm.planning.decision.domain.DecisionRequestRow;
import dev.mlaa.alm.planning.decision.mapper.DecisionRequestMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 결정 요청 고유의 규칙.
 *
 * <ul>
 *   <li>선택지 번호는 서버가 그 버전에서 보낸 차례대로 1부터 매긴다 — 추천과 답은 이 번호를 가리킨다.
 *   <li>선택지가 하나 이상, 추천과 「추천 못 한 까닭」 가운데 하나만. 추천에는 근거를 붙인다.
 *   <li>고치는 것은 사람만. 분류 · 종류는 바꾸지 않는다. 대체 · 취소 · 결정됨은 고치지 못하고, 보류는 다시 연 뒤에 고친다.
 *   <li>닫음을 바꾸는 쓰기에서는 닫음과 닫는 까닭만 바꾼다.
 * </ul>
 */
@Component
class DecisionRequestChecks implements KindChecks {

  private static final String CLOSE = "ji.close";
  private static final String CLOSE_REASON = "ji.close_reason";
  private static final String HELD = "보류";

  private static final List<String> OPTION_FIELDS =
      List.of("opt.name", "opt.effect", "opt.cost", "opt.follow");
  private static final List<String> BASIS_FIELDS = List.of("jb.text", "jb.mark");

  private final DecisionRequestMapper mapper;
  private final JsonMapper json = JsonMapper.builder().build();

  DecisionRequestChecks(DecisionRequestMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String kind() {
    return "결정 요청";
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {}

  @Override
  public void arrange(
      @Nullable CurrentAccount current,
      UUID projectId,
      @Nullable UUID recordId,
      Map<String, Object> values,
      Map<String, List<Map<String, Object>>> lines) {
    List<Map<String, Object>> options = lines.getOrDefault("opt_lines", List.of());
    List<Map<String, Object>> basis = lines.getOrDefault("jb_lines", List.of());
    int number = 0;
    for (Map<String, Object> option : options) {
      option.put("opt.no", String.valueOf(++number));
    }
    requireComplete(values, options.size(), basis.size());
    DecisionRequestRow before = recordId == null ? null : mapper.request(recordId);
    if (before == null) {
      if (values.get(CLOSE) != null) {
        throw invalid(CLOSE, "새 결정 요청은 닫은 채로 올리지 않습니다");
      }
      return;
    }
    if (current != null && !current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    requireChange(before, values, options, basis);
  }

  private static void requireComplete(Map<String, Object> values, int options, int basis) {
    if (options == 0) {
      throw invalid("opt_lines", "선택지를 하나 이상 적습니다");
    }
    Object reco = values.get("ji.reco");
    if ((reco == null) == (values.get("ji.noreco_reason") == null)) {
      throw invalid("ji.reco", "추천 선택지와 추천하지 못하는 이유 가운데 하나를 적습니다");
    }
    if (reco instanceof Integer chosen && chosen > options) {
      throw invalid("ji.reco", "없는 선택지를 추천했습니다");
    }
    if (reco != null && basis == 0) {
      throw invalid("jb_lines", "추천에는 근거를 붙입니다");
    }
    if ((values.get("ji.blocks") == null) != (values.get("ji.blocks_ver") == null)) {
      throw invalid("ji.blocks_ver", "막는 작업과 그 버전은 함께 적습니다");
    }
    if (values.get(CLOSE_REASON) != null && values.get(CLOSE) == null) {
      throw invalid(CLOSE_REASON, "닫는 까닭은 닫을 때만 적습니다");
    }
  }

  private void requireChange(
      DecisionRequestRow before,
      Map<String, Object> values,
      List<Map<String, Object>> options,
      List<Map<String, Object>> basis) {
    Map<String, Object> head = json.readValue(before.head(), new TypeReference<>() {});
    for (String column : List.of("class", "kind")) {
      if (!Objects.equals(head.get(column), values.get("ji." + column))) {
        throw invalid("ji." + column, "분류와 종류는 바꾸지 않습니다");
      }
    }
    boolean content =
        !Objects.equals(head.get("question"), values.get("ji.question"))
            || !Objects.equals(head.get("blocks_id"), text(values.get("ji.blocks")))
            || !Objects.equals(head.get("blocks_ver"), values.get("ji.blocks_ver"))
            || !Objects.equals(head.get("reco_no"), text(values.get("ji.reco")))
            || !Objects.equals(head.get("noreco_reason"), values.get("ji.noreco_reason"))
            || !same(list(before.options()), options, OPTION_FIELDS)
            || !same(list(before.basis()), basis, BASIS_FIELDS);
    Object was = head.get("close");
    Object now = values.get(CLOSE);
    if (!Objects.equals(was, now)) {
      if (was != null && (!HELD.equals(was) || now != null)) {
        throw invalid(CLOSE, "대체 · 취소한 결정 요청은 다시 열지 못합니다. 보류만 다시 엽니다");
      }
      if (content) {
        throw invalid(CLOSE, "닫거나 다시 열 때는 다른 내용을 바꾸지 않습니다");
      }
      return;
    }
    if (content && was != null) {
      throw invalid(CLOSE, "닫은 결정 요청은 고치지 못합니다. 보류는 다시 연 뒤에 고칩니다");
    }
    if (content && before.status().equals("결정됨")) {
      throw invalid(CLOSE, "결정 기록으로 이어진 결정 요청은 고치지 못합니다");
    }
  }

  private static boolean same(
      List<Map<String, Object>> before, List<Map<String, Object>> after, List<String> fields) {
    if (before.size() != after.size()) {
      return false;
    }
    for (int i = 0; i < before.size(); i++) {
      for (String field : fields) {
        if (!Objects.equals(before.get(i).get(field), after.get(i).get(field))) {
          return false;
        }
      }
    }
    return true;
  }

  private static @Nullable String text(@Nullable Object value) {
    return value == null ? null : value.toString();
  }

  private List<Map<String, Object>> list(String array) {
    return json.readValue(array, new TypeReference<>() {});
  }

  private static MlaaException invalid(String field, String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field, detail);
  }
}
