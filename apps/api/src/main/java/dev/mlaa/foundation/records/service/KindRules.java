package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.FieldChanges;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 종류 규칙 — 가리키는 칸 검사(잠금 포함) · 종류 훅 부르기 · 다른 행위 판정 · 상태 칸 찾기 */
@Component
final class KindRules {

  /**
   * 휴지통 넣기가 가리키는 기록을 세어 막는 짝 — 대상 종류 → 가리키는 종류(칸 · 수동 링크 모두). 휴지통 넣기의 지킴과 꺼내기의 링크 검사가 이 표 하나를 읽는다 —
   * 이 짝만 「먼저 잇고 뒤에 대상을 휴지통에 넣는」 차례로도 생기지 않는 상태라 꺼낼 때 막는다
   */
  private static final Map<String, String> TRASH_GUARDS =
      Map.of(KindInput.AREA, KindInput.REQUIREMENT);

  private final RecordMapper mapper;
  private final LineStores lineStores;
  private final RecordViews views;
  private final Map<String, KindChecks> checks = new LinkedHashMap<>();

  KindRules(
      RecordMapper mapper, LineStores lineStores, RecordViews views, List<KindChecks> checks) {
    checks.forEach(check -> this.checks.put(check.kind(), check));
    this.mapper = mapper;
    this.lineStores = lineStores;
    this.views = views;
  }

  /** 다른 기록을 가리키는 칸은 같은 프로젝트의, 정해진 종류의, 휴지통에 없는 기록이어야 하고, 구성원을 가리키는 칸은 이 조직의 구성원이어야 한다 */
  void requireRefs(UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    for (KindDefinition.Field field : definition.fields()) {
      String refKind = field.refKind();
      Object value = values.scalars().get(field.key());
      if (field.type().equals("member")
          && value instanceof String memberId
          && !mapper.memberExists(UUID.fromString(memberId))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field.key(), "이 조직의 구성원이어야 합니다");
      }
      if (refKind != null
          && value instanceof String id
          && !mapper.refExists(projectId, UUID.fromString(id), refKind)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "이 프로젝트의 " + refKind + " 기록이어야 합니다");
      }
    }
  }

  /** 참조 맞추기 뒤 다시 확인 — 검증 단계와 같은 검사를 대상이 잠긴 뒤에 한 번 더 한다(그사이 휴지통에 간 대상을 막는다) */
  void requireRefsAfterLink(
      UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    requireRefs(projectId, definition, values);
  }

  /** 휴지통 꺼내기의 참조 확인 — 가리키는 대상을 칸 차례대로 공유 잠금으로 잡으며 본다(꺼내는 중에 대상이 휴지통에 가지 못한다) */
  void requireRefsLocked(
      UUID projectId, KindDefinition definition, KindValidator.Validated values) {
    for (KindDefinition.Field field : definition.fields()) {
      String refKind = field.refKind();
      Object value = values.scalars().get(field.key());
      if (field.type().equals("member")
          && value instanceof String memberId
          && !mapper.memberExists(UUID.fromString(memberId))) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/field_values/" + field.key(), "이 조직의 구성원이어야 합니다");
      }
      if (refKind != null
          && value instanceof String id
          && mapper.refExistsForShare(projectId, UUID.fromString(id), refKind) == null) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/field_values/" + field.key(),
            "이 프로젝트의 " + refKind + " 기록이어야 합니다");
      }
    }
  }

  /** 그 종류의 고유 검사(있으면) — 가리키는 칸의 검사를 지난 값에만 부른다. 보낸 계정이 없는 길(미리 검증 · 승인된 변경 요청의 반영)은 값 검사만 한다. */
  void requireKindChecks(
      @Nullable CurrentAccount current,
      UUID projectId,
      @Nullable UUID recordId,
      KindDefinition definition,
      KindValidator.Validated values) {
    KindChecks check = checks.get(definition.kind());
    if (check != null) {
      if (current == null) {
        check.check(projectId, recordId, values.scalars());
      } else {
        check.check(current, projectId, recordId, values.scalars());
      }
      check.checkLines(projectId, recordId, values.lines());
      check.checkWithLines(projectId, recordId, values.scalars(), values.lines());
      check.arrange(current, projectId, recordId, values.scalars(), values.lines());
    }
  }

  /** 공통 기능 영역은 폐기하지 못한다 — 직접 고치기 · 변경 요청 반영이 같은 검사를 지난다 */
  void requireCommonKept(UUID recordId, String kind, @Nullable Map<String, Object> values) {
    if (kind.equals(KindInput.AREA)
        && values != null
        && "폐기".equals(values.get(KindInput.AREA_STATUS))
        && mapper.isCommonArea(recordId)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/field_values/" + KindInput.AREA_STATUS,
          "공통 기능 영역은 폐기하지 못합니다");
    }
  }

  /** 이 고치기를 쓰기 행위 대신 다른 행위로 판정해야 하는가 — 종류가 정한다. 칸 경로 변경이 어긋난 꼴이면 여기서는 넘기고 검증에서 거부한다 */
  KindChecks.@Nullable Judged judgedAs(
      RecordRow row, RecordUpdate request, @Nullable List<FieldChanges.Change> changes) {
    KindChecks check = checks.get(row.kind());
    if (check == null || (changes == null && request.fieldValues() == null)) {
      return null;
    }
    Map<String, Object> before = views.view(row, true).fieldValues();
    Map<String, Object> after = request.fieldValues();
    if (changes != null) {
      try {
        after = FieldChanges.apply(row.title(), before, FieldChanges.keyed(changes)).values();
      } catch (MlaaException e) {
        return null;
      }
    }
    return after == null ? null : check.judgedAs(before, after);
  }

  /** 휴지통 넣기를 막는 짝의 가리키는 종류(없으면 null) */
  static @Nullable String pointingKind(String kind) {
    return TRASH_GUARDS.get(kind);
  }

  /** 그 종류를 가리키는 쪽으로 둔 짝의 대상 종류 — 꺼낼 때 이 기록이 이은 링크 가운데 이 종류의 상대만 본다 */
  static List<String> guardedKinds(String kind) {
    return TRASH_GUARDS.entrySet().stream()
        .filter(guard -> guard.getValue().equals(kind))
        .map(Map.Entry::getKey)
        .sorted()
        .toList();
  }

  /**
   * 버전 쓰기에서 참조 맞추기 뒤 — 딸린 줄은 참조 맞추기가 잇지 않는다. 휴지통 검사를 받는 줄 칸이 새로 가리키는 대상만 공유 잠금하고, 잡았으면 그 종류의 줄 검사를
   * 다시 부른다
   */
  void requireLinesAfterLock(
      UUID projectId,
      UUID recordId,
      int version,
      KindDefinition definition,
      KindValidator.Validated values) {
    KindChecks lineCheck = checks.get(definition.kind());
    if (lineCheck != null
        && lockNewLineTargets(
            definition,
            lineCheck,
            values,
            version > 1 ? storedLines(definition, lineCheck, recordId, version - 1) : null)) {
      UUID checked = version > 1 ? recordId : null;
      lineCheck.checkLines(projectId, checked, values.lines());
      lineCheck.checkWithLines(projectId, checked, values.scalars(), values.lines());
    }
  }

  /** 휴지통 꺼내기 — 딸린 줄이 휴지통 검사를 받는 칸으로 가리키는 대상은 전부 공유 잠금(뒤의 종류 검사가 잠근 뒤 값으로 본다) */
  void lockLineTargets(KindDefinition definition, KindValidator.Validated values) {
    KindChecks lineCheck = checks.get(definition.kind());
    if (lineCheck != null) {
      lockNewLineTargets(definition, lineCheck, values, null);
    }
  }

  static boolean hasLines(KindDefinition definition) {
    return definition.lineArrays() != null && !definition.lineArrays().isEmpty();
  }

  /** 범위에서 빼기에 쓰는 상태 칸 — 「폐기」 값을 가진 상태 칸. 없으면 그 종류는 범위에서 빼지 않는다 */
  static String statusField(KindDefinition definition) {
    for (KindDefinition.Field field : definition.fields()) {
      List<String> values = field.values();
      if (field.key().endsWith(".status") && values != null && values.contains("폐기")) {
        return field.key();
      }
    }
    throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이 종류는 범위에서 빼지 않습니다");
  }

  /** 앞 상태를 찾지 못했을 때 — 상태 칸의 첫 값(폐기 아닌 것) */
  static String firstNotDiscarded(KindDefinition definition, String key) {
    for (KindDefinition.Field field : definition.fields()) {
      List<String> values = field.values();
      if (field.key().equals(key) && values != null) {
        for (String value : values) {
          if (!value.equals("폐기")) {
            return value;
          }
        }
      }
    }
    throw new IllegalStateException("상태 칸에 폐기 아닌 값이 없다 — " + key);
  }

  /**
   * 딸린 줄이 휴지통 검사를 받는 칸(종류 훅이 밝힌 칸)으로 가리키는 대상 가운데 앞 판(previous — null이면 전부)에 없던 것을 한 번씩 공유 잠금한다. 잡은
   * 것이 있으면 true — 부르는 쪽이 그 종류의 줄 검사를 잠근 뒤 값으로 다시 본다
   */
  private boolean lockNewLineTargets(
      KindDefinition definition,
      KindChecks check,
      KindValidator.Validated values,
      @Nullable Map<String, List<Map<String, Object>>> previous) {
    Set<String> fields = check.trashCheckedLineFields();
    if (fields.isEmpty()) {
      return false;
    }
    Set<String> before = previous == null ? Set.of() : lineTargets(definition, fields, previous);
    Set<UUID> targets = new TreeSet<>();
    for (String target : lineTargets(definition, fields, values.lines())) {
      if (!before.contains(target)) {
        targets.add(UUID.fromString(target.substring(target.indexOf('\u0001') + 1)));
      }
    }
    for (UUID target : targets) {
      mapper.lockShared(target);
    }
    return !targets.isEmpty();
  }

  /** 휴지통 검사를 받는 줄 칸이 가리키는 (칸 키, 대상 ID) */
  private static Set<String> lineTargets(
      KindDefinition definition, Set<String> fields, Map<String, List<Map<String, Object>>> lines) {
    Set<String> found = new HashSet<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      for (Map<String, Object> line : lines.getOrDefault(array.name(), List.of())) {
        for (String key : fields) {
          Object target = line.get(key);
          if (target != null) {
            found.add(key + '\u0001' + target);
          }
        }
      }
    }
    return found;
  }

  /** 앞 판의 줄 — 휴지통 검사를 받는 칸이 든 배열만 읽는다 */
  private Map<String, List<Map<String, Object>>> storedLines(
      KindDefinition definition, KindChecks check, UUID recordId, int version) {
    Set<String> fields = check.trashCheckedLineFields();
    Map<String, List<Map<String, Object>>> lines = new LinkedHashMap<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      if (array.fields().stream().anyMatch(field -> fields.contains(field.key()))) {
        lines.put(array.name(), lineStores.read(array, recordId, version));
      }
    }
    return lines;
  }
}
