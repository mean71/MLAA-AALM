package dev.mlaa.alm.planning.decision.service;

import dev.mlaa.alm.planning.api.DecisionRequestDtos.Answer;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.AnswerResult;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Answers;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Basis;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Close;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Form;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.FormItem;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Given;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Group;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Item;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Option;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Page;
import dev.mlaa.alm.planning.api.DecisionRequestDtos.Result;
import dev.mlaa.alm.planning.api.WorkDtos.RecordRef;
import dev.mlaa.alm.planning.decision.domain.DecisionRequestRow;
import dev.mlaa.alm.planning.decision.mapper.DecisionRequestMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 결정 요청의 목록 · 선택 양식 · 일괄 답 · 닫기. 올리기와 고치기는 기록 엔진의 연산을 그대로 쓴다.
 *
 * <p>답은 사람만 한다 — 답할 권한과 승인 권한을 함께 가진 업무 계정이다. 답 기록은 승인이 아니다.
 */
@Service
public class DecisionRequestService {

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String ANSWER = "P-JUDGMENT-ANSWER";
  private static final String APPROVE = "P-BASELINE-CHANGE";
  private static final String DRAFT = "P-JUDGMENT-DRAFT";

  private static final Set<String> STATUSES = Set.of("열림", "답함", "결정됨", "보류", "대체", "취소", "반영 확인");

  /** 머리 표 컬럼과 칸 */
  private static final List<Map.Entry<String, String>> HEAD =
      List.of(
          Map.entry("question", "ji.question"),
          Map.entry("class", "ji.class"),
          Map.entry("kind", "ji.kind"),
          Map.entry("blocks_id", "ji.blocks"),
          Map.entry("blocks_ver", "ji.blocks_ver"),
          Map.entry("reco_no", "ji.reco"),
          Map.entry("noreco_reason", "ji.noreco_reason"),
          Map.entry("close", "ji.close"),
          Map.entry("close_reason", "ji.close_reason"));

  private final DecisionRequestMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final WriteTemplate writes;
  private final RecordWrites records;
  private final TransactionTemplate reading;
  private final JsonMapper json = JsonMapper.builder().build();

  DecisionRequestService(
      DecisionRequestMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      WriteTemplate writes,
      RecordWrites records,
      PlatformTransactionManager manager) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.writes = writes;
    this.records = records;
    this.reading = new TransactionTemplate(manager);
    this.reading.setReadOnly(true);
  }

  @Transactional(readOnly = true)
  public Page list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String status,
      @Nullable UUID blocksId,
      @Nullable String search,
      List<String> filter,
      int page,
      int size) {
    requireVisible(current, projectId);
    String text = search == null || search.isBlank() ? null : search.strip();
    if (page < 1
        || !Set.of(25, 50, 100).contains(size)
        || (text != null && text.length() > 200)
        || (status != null && !STATUSES.contains(status))) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    String category = chosen(filter, "ji.class");
    String type = chosen(filter, "ji.kind");
    if (filter.stream()
        .anyMatch(rule -> !rule.startsWith("ji.class:eq:") && !rule.startsWith("ji.kind:eq:"))) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "분류와 종류로만 거릅니다");
    }
    List<Item> items =
        mapper
            .requests(
                projectId, status, blocksId, text, category, type, size, (long) (page - 1) * size)
            .stream()
            .map(this::item)
            .toList();
    int total = mapper.countRequests(projectId, status, blocksId, text, category, type);
    return new Page(items, total, page, size);
  }

  private static @Nullable String chosen(List<String> filter, String column) {
    String prefix = column + ":eq:";
    return filter.stream()
        .filter(rule -> rule.startsWith(prefix))
        .map(rule -> rule.substring(prefix.length()))
        .findFirst()
        .orElse(null);
  }

  /** 내가 답할 수 있는 열린 물음 — 묶음 종류(가 · 나 · 다)와 막는 작업 차례. 답할 수 없는 사람에게는 빈 양식이다. */
  @Transactional(readOnly = true)
  public Form form(CurrentAccount current, UUID projectId) {
    requireVisible(current, projectId);
    if (!current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    if (!mayAnswer(current, projectId)) {
      return new Form(List.of());
    }
    List<DecisionRequestRow> open =
        new ArrayList<>(mapper.requests(projectId, "열림", null, null, null, null, 100, 0));
    open.sort(
        Comparator.comparing(DecisionRequestRow::bundle)
            .thenComparing(this::blocksNo)
            .thenComparing(DecisionRequestRow::no));
    Map<String, Group> groups = new LinkedHashMap<>();
    for (DecisionRequestRow row : open) {
      RecordRef blocks = blocks(row);
      String key = row.bundle() + "|" + (blocks == null ? "" : blocks.id());
      groups
          .computeIfAbsent(key, any -> new Group(row.bundle(), blocks, new ArrayList<>()))
          .items()
          .add(formItem(row));
    }
    return new Form(List.copyOf(groups.values()));
  }

  /** 일괄 답 — 효력은 항목마다다(한 항목이 거부되어도 나머지는 기록한다). */
  public AnswerResult answer(
      CurrentAccount current,
      UUID projectId,
      Answers request,
      RequestLedgerPort.@Nullable Key requestKey) {
    return writes.execute(
        new WriteCommand(current, projectId, ANSWER, projectId, requestKey),
        new WriteStep<AnswerResult>() {
          @Override
          public Class<AnswerResult> resultType() {
            return AnswerResult.class;
          }

          @Override
          public void checkVersion() {}

          @Override
          public void validate() {
            if (!current.human() || !mayAnswer(current, projectId)) {
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
            }
            long distinct = request.answers().stream().map(Given::itemId).distinct().count();
            if (distinct != request.answers().size()) {
              throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "한 물음에는 답을 하나만 보냅니다");
            }
          }

          @Override
          public AnswerResult apply() {
            return record(current, projectId, request.answers());
          }

          @Override
          public UUID targetId(AnswerResult result) {
            return projectId;
          }
        });
  }

  private AnswerResult record(CurrentAccount current, UUID projectId, List<Given> given) {
    UUID batch = UUID.randomUUID();
    boolean opened = false;
    List<Result> results = new ArrayList<>();
    for (Given answer : given) {
      UUID item = answer.itemId();
      if (!projectId.equals(mapper.projectOf(item)) || mapper.lock(item) == null) {
        results.add(new Result(item, "거부됨", "이 프로젝트에 없는 물음입니다"));
        continue;
      }
      DecisionRequestRow row = mapper.request(item);
      if (row == null || row.version() != answer.itemVersion()) {
        results.add(new Result(item, "물음이 바뀜 — 다시 보기", null));
        continue;
      }
      Integer choice = answer.choice();
      String refusal = refusal(row, choice);
      if (choice == null || refusal != null) {
        results.add(new Result(item, "거부됨", refusal));
        continue;
      }
      if (!opened) {
        mapper.insertBatch(
            batch,
            current.organizationId(),
            current.linkId(),
            Objects.requireNonNull(current.sessionId()));
        opened = true;
      }
      String utterance = answer.utterance();
      mapper.insertAnswer(
          UUID.randomUUID(),
          current.organizationId(),
          batch,
          item,
          row.version(),
          String.valueOf(choice),
          utterance == null || utterance.isBlank() ? null : utterance.strip());
      results.add(new Result(item, "기록됨", null));
    }
    return new AnswerResult(batch, results);
  }

  private @Nullable String refusal(DecisionRequestRow row, @Nullable Integer choice) {
    if (!row.status().equals("열림")) {
      return "이미 " + row.status() + " 상태인 물음입니다";
    }
    if (choice == null) {
      return "선택지를 고릅니다";
    }
    return list(row.options()).stream()
            .noneMatch(option -> String.valueOf(choice).equals(option.get("opt.no")))
        ? "없는 선택지입니다"
        : null;
  }

  /** 닫기와 다시 열기 — 닫음 값만 바꾼 새 버전. 규칙은 결정 요청의 고치기 검사가 본다. */
  public Saved close(
      CurrentAccount current,
      UUID recordId,
      Close request,
      RequestLedgerPort.@Nullable Key requestKey) {
    RecordUpdate update =
        Objects.requireNonNull(reading.execute(any -> closing(current, recordId, request)));
    return records.update(current, recordId, update, requestKey);
  }

  private RecordUpdate closing(CurrentAccount current, UUID recordId, Close request) {
    scope.organization(current.organizationId());
    UUID projectId = mapper.projectOf(recordId);
    DecisionRequestRow row = projectId == null ? null : mapper.request(recordId);
    if (projectId == null || row == null || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, DRAFT, recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    Map<String, Object> values = values(row);
    values.remove("ji.close");
    values.remove("ji.close_reason");
    String close = request.close();
    if (close != null) {
      values.put("ji.close", close);
      String reason = request.closeReason();
      if (reason != null && !reason.isBlank()) {
        values.put("ji.close_reason", reason.strip());
      }
    }
    return new RecordUpdate(request.baseVersion(), null, values);
  }

  /** 지금 버전의 값 묶음(줄 포함) — 기록 고치기에 그대로 다시 실을 수 있는 모양 */
  private Map<String, Object> values(DecisionRequestRow row) {
    Map<String, Object> head = json.readValue(row.head(), new TypeReference<>() {});
    Map<String, Object> values = new LinkedHashMap<>();
    for (Map.Entry<String, String> column : HEAD) {
      Object value = head.get(column.getKey());
      if (value != null) {
        values.put(
            column.getValue(),
            column.getKey().equals("reco_no") ? Integer.valueOf(value.toString()) : value);
      }
    }
    values.put("opt_lines", list(row.options()));
    values.put("jb_lines", list(row.basis()));
    return values;
  }

  private Item item(DecisionRequestRow row) {
    Map<String, Object> values = values(row);
    values.put("ji.bundle", row.bundle());
    long unchecked =
        list(row.basis()).stream()
            .filter(line -> "일반 사실 — 확인 안 함".equals(line.get("jb.mark")))
            .count();
    String answer = row.answer();
    return new Item(
        row.id(),
        row.no(),
        row.title(),
        row.version(),
        "초안",
        values,
        row.status(),
        blocks(row),
        row.accountId(),
        answer == null ? null : json.readValue(answer, Answer.class),
        (int) unchecked);
  }

  private FormItem formItem(DecisionRequestRow row) {
    Map<String, Object> values = values(row);
    List<Basis> basis =
        list(row.basis()).stream()
            .map(line -> new Basis(text(line, "jb.text"), text(line, "jb.mark")))
            .toList();
    List<Option> options =
        list(row.options()).stream()
            .map(line ->
                new Option(
                    Integer.parseInt(text(line, "opt.no")),
                    text(line, "opt.name"),
                    text(line, "opt.effect"),
                    (String) line.get("opt.cost"),
                    (String) line.get("opt.follow")))
            .toList();
    return new FormItem(
        row.id(),
        row.version(),
        row.no(),
        text(values, "ji.question"),
        (Integer) values.get("ji.reco"),
        (String) values.get("ji.noreco_reason"),
        basis,
        options);
  }

  private static String text(Map<String, Object> values, String key) {
    return (String) Objects.requireNonNull(values.get(key), key);
  }

  /** 답하는 사람 — 소유자 계정이 아닌 업무 계정이고, 답할 권한과 승인 권한을 함께 가진다 */
  private boolean mayAnswer(CurrentAccount current, UUID projectId) {
    return current.kind().equals("작업")
        && permissions.allowed(current, ANSWER, projectId)
        && permissions.allowed(current, APPROVE, projectId);
  }

  private void requireVisible(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  private @Nullable RecordRef blocks(DecisionRequestRow row) {
    String blocks = row.blocks();
    return blocks == null ? null : json.readValue(blocks, RecordRef.class);
  }

  private String blocksNo(DecisionRequestRow row) {
    RecordRef blocks = blocks(row);
    return blocks == null ? "~" : blocks.no();
  }

  private List<Map<String, Object>> list(String array) {
    return json.readValue(array, new TypeReference<>() {});
  }
}
