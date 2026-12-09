package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.RecordBatchWrites;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchRequest;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.BatchResult;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.Item;
import dev.mlaa.foundation.records.dto.RecordBatchDtos.Result;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.service.RecordService.EditRecord;
import dev.mlaa.foundation.records.service.RecordService.NewRecord;
import dev.mlaa.foundation.records.service.RecordService.RecordWrite;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 여러 기록 한 처리의 바깥 층 — 요청의 건을 기록 엔진의 쓰기 한 건으로 옮기고 엔진의 여러 기록 경계(RecordService.writeAll)를 한 번 부른다. 건마다
 * 판정 · 버전 확인 · 검증 · 감사는 한 건짜리 쓰기와 같다.
 *
 * <p>지금 릴리스는 「전부 아니면 없음」만 받는다 — 한 건이라도 거부되면 그 건의 순번 · 칸 경로(/items/순번/…)로 답하고 아무것도 남기지 않는다. 「되는 것만」은
 * 422. 승인본을 고치는 건이 하나라도 있으면 그 건들을 모두 짚어 요청 전부를 422로 거부한다(승인본은 변경 요청으로). 한 요청의 건은 모두 같은 쓰기 행위여야 한다.
 * 새 기록끼리 가리키면 가리킴이 풀리는 차례로 넣는다(서로 가리키는 고리는 받지 않는다).
 *
 * <p>아직 하지 않는 건(그 건 때문에 요청 전부 422): 범위에서 빼기 · 휴지통으로.
 */
@Service
public class RecordBatchService implements RecordBatchWrites {

  private static final String CREATE = "만들기";
  private static final String UPDATE = "고치기";
  private static final Set<String> NOT_YET = Set.of("범위에서 빼기", "휴지통으로");

  /** 지금 받는 모드 — 건마다 결과를 내는 「되는 것만」은 다음 릴리스에 연다(값은 계약에 남아 있다) */
  private static final String ALL_OR_NOTHING = "전부 아니면 없음";

  private static final String WHAT_WORKS = "되는 것만";

  private final RecordService records;
  private final RequestLedgerPort ledger;
  private final DbScope scope;

  RecordBatchService(RecordService records, RequestLedgerPort ledger, DbScope scope) {
    this.records = records;
    this.ledger = ledger;
    this.scope = scope;
  }

  @Override
  @Transactional
  public BatchResult write(
      CurrentAccount current,
      UUID projectId,
      BatchRequest request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    if (WHAT_WORKS.equals(request.mode())) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/mode", "지금은 「전부 아니면 없음」만 받습니다");
    }
    if (!ALL_OR_NOTHING.equals(request.mode())) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/mode", "정해진 값 가운데 하나여야 합니다");
    }
    BatchResult earlier = ledger.begin(current, requestKey, BatchResult.class);
    if (earlier != null) {
      return earlier;
    }
    List<Item> items = request.items();
    List<@Nullable RecordWrite> writes = new ArrayList<>();
    Map<Integer, MlaaException> refused = new HashMap<>();
    for (int i = 0; i < items.size(); i++) {
      try {
        writes.add(toWrite(projectId, items.get(i)));
      } catch (MlaaException e) {
        writes.add(null);
        refused.put(i, e);
      }
    }
    // 한 요청의 건은 모두 같은 쓰기 행위 — 권한 판정의 범위가 건마다 갈리지 않게
    Set<String> actions = new LinkedHashSet<>();
    for (RecordWrite write : writes) {
      if (write != null) {
        String action = records.writeAction(current, projectId, write);
        if (action != null) {
          actions.add(action);
        }
      }
    }
    if (actions.size() > 1) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/items", "한 요청의 건은 모두 같은 쓰기 행위여야 합니다");
    }
    // 승인본을 고치는 건 — 하나라도 있으면 그 건들을 모두 짚어 요청 전부를 거부한다(일부만 저장하지 않는다)
    List<String> approved = new ArrayList<>();
    for (int i = 0; i < writes.size(); i++) {
      if (writes.get(i) instanceof EditRecord edited
          && records.approvedNow(current, edited.recordId())) {
        approved.add("/items/" + i + "/record_id");
      }
    }
    if (!approved.isEmpty()) {
      throw MlaaException.fields(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 바꿉니다", approved);
    }
    List<Integer> order = order(items, writes, refused);
    if (!refused.isEmpty()) {
      int first = refused.keySet().stream().min(Integer::compare).orElseThrow();
      throw RecordService.atItem(first, java.util.Objects.requireNonNull(refused.get(first)));
    }
    List<RecordWrite> ordered = new ArrayList<>();
    for (int index : order) {
      ordered.add(java.util.Objects.requireNonNull(writes.get(index)));
    }
    List<Saved> saved = records.writeAll(current, ordered, order);
    Result[] results = new Result[items.size()];
    for (int k = 0; k < order.size(); k++) {
      Item item = items.get(order.get(k));
      Saved one = saved.get(k);
      results[order.get(k)] =
          new Result(item.clientKey(), one.id(), one.version(), "저장됨", one.lineKeys());
    }
    BatchResult result = new BatchResult(List.of(results));
    ledger.complete(current, requestKey, result);
    return result;
  }

  /** 요청의 건 하나 → 엔진의 쓰기 한 건(건 안의 경로로 거부) */
  private static RecordWrite toWrite(UUID projectId, Item item) {
    if (NOT_YET.contains(item.op())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/op", "이 처리에서 아직 하지 않는 건입니다 — 기록마다 따로 처리해 주세요");
    }
    if (item.fieldValues() == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/field_values", "만들기 · 고치기는 값 묶음이 필요합니다");
    }
    if (item.op().equals(CREATE)) {
      if (item.kind() == null || item.kind().isBlank()) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/kind", "새로 만들 기록 종류가 필요합니다");
      }
      String description =
          item.description() == null || item.description().isNull()
              ? null
              : item.description().asString();
      return new NewRecord(
          projectId,
          new RecordCreate(
              item.recordId(), item.kind(), item.title(), item.fieldValues(), description));
    }
    if (item.op().equals(UPDATE)) {
      if (item.recordId() == null || item.baseVersion() == null) {
        throw MlaaException.field(
            ErrorCode.SCHEMA_VIOLATION, "/base_version", "고치기는 기록과 본 버전이 필요합니다");
      }
      return new EditRecord(
          item.recordId(),
          new RecordUpdate(
              item.baseVersion(),
              item.title(),
              item.fieldValues(),
              item.description(),
              item.gitLink()),
          null,
          projectId);
    }
    throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/op", "정해진 값 가운데 하나여야 합니다");
  }

  /** 넣는 차례 — 새 기록을 가리키는 건은 그 새 기록 뒤로(요청의 차례를 되도록 지킨다). 서로 가리키는 고리에 든 건은 거부로 옮긴다. */
  private List<Integer> order(
      List<Item> items, List<@Nullable RecordWrite> writes, Map<Integer, MlaaException> refused) {
    Map<String, Integer> created = new HashMap<>();
    for (int i = 0; i < writes.size(); i++) {
      if (writes.get(i) instanceof NewRecord && items.get(i).recordId() != null) {
        created.put(items.get(i).recordId().toString().toLowerCase(Locale.ROOT), i);
      }
    }
    Map<Integer, Set<Integer>> after = new HashMap<>();
    int[] waiting = new int[writes.size()];
    for (int i = 0; i < writes.size(); i++) {
      RecordWrite write = writes.get(i);
      if (write == null || created.isEmpty()) {
        continue;
      }
      String kind = write instanceof NewRecord n ? n.request().kind() : null;
      Map<String, Object> values = items.get(i).fieldValues();
      List<String> fields =
          kind != null
              ? records.referenceFields(kind)
              : List.copyOf(values == null ? Set.<String>of() : values.keySet());
      Set<Integer> needs = new HashSet<>();
      for (String field : fields) {
        Object value = values == null ? null : values.get(field);
        if (value instanceof String id) {
          Integer target = created.get(id.toLowerCase(Locale.ROOT));
          if (target != null && target != i) {
            needs.add(target);
          }
        }
      }
      for (int target : needs) {
        after.computeIfAbsent(target, any -> new HashSet<>()).add(i);
        waiting[i]++;
      }
    }
    List<Integer> order = new ArrayList<>();
    Deque<Integer> ready = new ArrayDeque<>();
    for (int i = 0; i < writes.size(); i++) {
      if (writes.get(i) != null && waiting[i] == 0) {
        ready.add(i);
      }
    }
    while (!ready.isEmpty()) {
      int next = ready.stream().min(Integer::compare).orElseThrow();
      ready.remove(next);
      order.add(next);
      for (int follower : after.getOrDefault(next, Set.of())) {
        if (--waiting[follower] == 0) {
          ready.add(follower);
        }
      }
    }
    for (int i = 0; i < writes.size(); i++) {
      if (writes.get(i) != null && !order.contains(i)) {
        refused.put(
            i,
            MlaaException.field(
                ErrorCode.VALUE_CHECK_FAILED, "/field_values", "같은 요청의 새 기록끼리 서로 가리킬 수 없습니다"));
      }
    }
    return order;
  }
}
