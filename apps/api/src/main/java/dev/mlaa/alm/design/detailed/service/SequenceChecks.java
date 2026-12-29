package dev.mlaa.alm.design.detailed.service;

import dev.mlaa.alm.design.detailed.mapper.DetailedDesignMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * 시퀀스의 고유 검사 — ① 메시지가 하나 이상 ② 순번은 1부터의 숫자 ③ 참여자는 이 프로젝트의 사람 · 컨테이너 · 바깥 시스템 요소, 메시지의 API는 이 프로젝트의
 * API ④ 조각은 처음 ≤ 끝이고 서로 걸치지 않는다. 같은 버전 안의 줄 가리킴은 종류 정의가 본다. 줄 안의 가리키는 칸은 기록 엔진의 머리 칸 검사에 들지 않아 여기서
 * 본다.
 */
@Component
class SequenceChecks implements KindChecks {

  static final String KIND = "시퀀스";
  private static final String PARTICIPANTS = "sqp_lines";
  private static final String MESSAGES = "sqm_lines";
  private static final String FRAGMENTS = "sqf_lines";

  private final DetailedDesignMapper mapper;

  SequenceChecks(DetailedDesignMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public String kind() {
    return KIND;
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {
    // 머리 칸의 가리킴은 기록 엔진이 본다
  }

  @Override
  public Set<String> trashCheckedLineFields() {
    return Set.of("sqp.el", "sqm.api");
  }

  @Override
  public void checkLines(
      UUID projectId, @Nullable UUID recordId, Map<String, List<Map<String, Object>>> lines) {
    List<Map<String, Object>> participants = lines.getOrDefault(PARTICIPANTS, List.of());
    List<Map<String, Object>> messages = lines.getOrDefault(MESSAGES, List.of());
    List<Map<String, Object>> fragments = lines.getOrDefault(FRAGMENTS, List.of());
    if (messages.isEmpty()) {
      throw fail("/field_values/" + MESSAGES, "메시지가 하나 이상 있어야 합니다");
    }
    for (int i = 0; i < participants.size(); i++) {
      number(participants.get(i), PARTICIPANTS, i, "sqp.no");
      Object element = participants.get(i).get("sqp.el");
      if (element instanceof String id
          && !mapper.sequenceParticipantExists(projectId, UUID.fromString(id))) {
        throw fail(at(PARTICIPANTS, i, "sqp.el"), "참여자는 이 프로젝트의 사람 · 컨테이너 · 바깥 시스템 요소여야 합니다");
      }
    }
    for (int i = 0; i < messages.size(); i++) {
      number(messages.get(i), MESSAGES, i, "sqm.no");
      Object api = messages.get(i).get("sqm.api");
      if (api instanceof String id && !mapper.apiExists(projectId, UUID.fromString(id))) {
        throw fail(at(MESSAGES, i, "sqm.api"), "이 프로젝트의 API 기록이어야 합니다");
      }
    }
    List<int[]> ranges = new ArrayList<>();
    for (int i = 0; i < fragments.size(); i++) {
      number(fragments.get(i), FRAGMENTS, i, "sqf.no");
      int first = number(fragments.get(i), FRAGMENTS, i, "sqf.first");
      int last = number(fragments.get(i), FRAGMENTS, i, "sqf.last");
      if (first > last) {
        throw fail(at(FRAGMENTS, i, "sqf.last"), "끝 메시지가 처음 메시지보다 앞설 수 없습니다");
      }
      for (int[] other : ranges) {
        boolean apart = last < other[0] || first > other[1];
        boolean inside = first >= other[0] && last <= other[1];
        boolean around = first <= other[0] && last >= other[1];
        if (!apart && !inside && !around) {
          throw fail(at(FRAGMENTS, i, "sqf.first"), "조각의 범위가 다른 조각과 걸칩니다");
        }
      }
      ranges.add(new int[] {first, last});
    }
  }

  /** 순번 칸의 값 — 1부터의 숫자(아홉 자리까지) */
  private static int number(Map<String, Object> line, String array, int index, String field) {
    if (line.get(field) instanceof String text && text.matches("[1-9][0-9]{0,8}")) {
      return Integer.parseInt(text);
    }
    throw fail(at(array, index, field), "순번은 1부터의 숫자여야 합니다");
  }

  private static String at(String array, int index, String field) {
    return "/field_values/" + array + "/" + index + "/" + field;
  }

  private static MlaaException fail(String pointer, String message) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, pointer, message);
  }
}
