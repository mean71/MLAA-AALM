package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** 버전 쓰기 — 버전 한 줄 · 머리 표 줄 · 참조(추적 링크) · 딸린 줄을 같은 트랜잭션에서 넣는다 */
@Component
final class VersionWriter {

  private final RecordMapper mapper;
  private final HeadStores headStores;
  private final LineStores lineStores;
  private final FieldReferences references;
  private final KindRules rules;
  private final JsonMapper json = JsonMapper.builder().build();

  VersionWriter(
      RecordMapper mapper,
      HeadStores headStores,
      LineStores lineStores,
      FieldReferences references,
      KindRules rules) {
    this.mapper = mapper;
    this.headStores = headStores;
    this.lineStores = lineStores;
    this.references = references;
    this.rules = rules;
  }

  List<LineKey> write(
      CurrentAccount current,
      UUID projectId,
      UUID recordId,
      int version,
      String title,
      KindDefinition definition,
      KindValidator.Validated values,
      @Nullable UUID changeRequestId,
      @Nullable String description,
      @Nullable String gitLink) {
    mapper.insertVersion(
        recordId,
        version,
        current.organizationId(),
        title,
        definition.defVer(),
        current.accountId(),
        json.writeValueAsString(HeadStores.kept(definition, values.scalars())),
        changeRequestId,
        description,
        gitLink,
        current.principalKind().origin(),
        current.connectionId());
    // 머리 표가 있는 종류 — 그 칸의 값은 머리 표에만 둔다(버전마다 한 줄, 같은 트랜잭션)
    headStores.insert(definition, current.organizationId(), recordId, version, values.scalars());
    // 칸이 다른 기록을 가리키면 그것도 추적 링크다 — 같은 트랜잭션에서 맞춘다
    List<FieldReferences.Reference> refs = new ArrayList<>();
    for (KindDefinition.Field field : definition.fields()) {
      String linkKind = field.linkKind();
      if (linkKind != null && values.scalars().get(field.key()) instanceof String id) {
        refs.add(new FieldReferences.Reference(field.key(), UUID.fromString(id), linkKind));
      }
    }
    references.sync(current.organizationId(), recordId, version, refs);
    // 새로 잇는 대상은 참조 맞추기가 공유 잠금으로 잡았다 — 그 아래서 휴지통에 가지 않았는지 다시 본다
    rules.requireRefsAfterLink(projectId, definition, values);
    // 딸린 줄은 참조 맞추기가 잇지 않는다 — 휴지통 검사를 받는 줄 칸이 새로 가리키는 대상만 공유 잠금하고, 잡았으면 그 종류의 줄 검사를 다시 부른다
    rules.requireLinesAfterLock(projectId, recordId, version, definition, values);
    // 재확인 대상은 판이 승인본이 될 때만 연다(직접 승인 · 승인본 변경 반영 — approved). 초안 고치기는 만들지 않는다
    // 딸린 줄 — 줄 배열마다 종류 정의가 적은 줄 표에 넣는다. 줄 ID는 기록 하나에 한 차례(배열과 무관)로 매긴다
    List<LineKey> keys = new ArrayList<>();
    if (values.lines().values().stream().allMatch(List::isEmpty)) {
      return keys;
    }
    Integer seq = mapper.lineSeqForUpdate(recordId);
    if (seq == null) {
      throw new IllegalStateException("기록 줄이 없다");
    }
    int next = seq;
    Map<KindDefinition.LineArray, List<Integer>> ids = new LinkedHashMap<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      List<Map<String, Object>> lines = values.lines().getOrDefault(array.name(), List.of());
      if (lines.isEmpty()) {
        continue;
      }
      if (array.store() != null && array.store().position() != null) {
        ids.put(array, positions(array, lines, keys));
        continue;
      }
      Set<Integer> known = new HashSet<>(lineStores.lineIdsEver(array, recordId));
      List<Integer> lineIds = new ArrayList<>();
      for (Map<String, Object> line : lines) {
        Object given = line.get(KindValidator.LINE_ID);
        if (given instanceof Integer id) {
          // 이미 있던 줄만 같은 ID로 온다 — 쓰지 않은 번호나 앞으로 매길 번호는 받지 않는다
          if (!known.contains(id)) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "없는 줄 ID입니다 — " + id);
          }
          lineIds.add(id);
        } else {
          int lineId = next++;
          lineIds.add(lineId);
          Object clientKey = line.get(KindValidator.CLIENT_KEY);
          if (clientKey instanceof String key) {
            keys.add(new LineKey(array.name(), key, lineId));
          }
        }
      }
      ids.put(array, lineIds);
    }
    if (next != seq) {
      // 다음 줄 ID를 먼저 올리고 줄을 넣는다(DB가 「줄 ID < 다음 줄 ID」를 본다)
      mapper.setLineSeq(recordId, next);
    }
    for (Map.Entry<KindDefinition.LineArray, List<Integer>> entry : ids.entrySet()) {
      KindDefinition.LineArray array = entry.getKey();
      // 번호 없이 온 새 줄의 번호는 여기서 매긴다(기록을 잠근 뒤라 겹치지 않는다) — 걷어낸 번호는 다시 쓰지 않는다
      int reused = lineStores.number(array, recordId, values.lines().get(array.name()));
      if (reused >= 0) {
        KindDefinition.LineNumber number = Objects.requireNonNull(array.number());
        throw MlaaException.field(
            ErrorCode.SCHEMA_VIOLATION,
            "/field_values/"
                + array.name()
                + "/"
                + reused
                + "/"
                + number.field().replace("~", "~0").replace("/", "~1"),
            "이 기록에서 이미 쓴 번호는 새 줄에 다시 쓰지 않습니다 — 번호를 비워 보내면 서버가 매깁니다");
      }
      lineStores.insert(
          array,
          current.organizationId(),
          recordId,
          version,
          values.lines().get(array.name()),
          entry.getValue());
    }
    return keys;
  }

  /** 차례가 곧 줄 ID인 줄 배열 — 받은 line_id는 보지 않고 보낸 차례(0부터)로 다시 매긴다. 줄 ID 번호를 쓰지 않는다 */
  private static List<Integer> positions(
      KindDefinition.LineArray array, List<Map<String, Object>> lines, List<LineKey> keys) {
    List<Integer> positions = new ArrayList<>();
    for (int i = 0; i < lines.size(); i++) {
      if (lines.get(i).get(KindValidator.CLIENT_KEY) instanceof String key) {
        keys.add(new LineKey(array.name(), key, i));
      }
      positions.add(i);
    }
    return positions;
  }
}
