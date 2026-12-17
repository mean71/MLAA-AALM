package dev.mlaa.alm.design.data.service;

import dev.mlaa.alm.design.data.domain.ColumnReferrer;
import dev.mlaa.alm.design.data.domain.DesignQuery;
import dev.mlaa.alm.design.data.domain.DesignRow;
import dev.mlaa.alm.design.data.domain.GapCount;
import dev.mlaa.alm.design.data.domain.RecordHead;
import dev.mlaa.alm.design.data.domain.ReferencePair;
import dev.mlaa.alm.design.data.domain.StoredPair;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.DesignItem;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.DesignPage;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.Erd;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.PairItem;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.Referrer;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.TableDetail;
import dev.mlaa.alm.design.data.mapper.DataDesignMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 데이터 설계 조회 — 테이블 정의서 목록 · 테이블 하나의 본문 · ERD · 무결성 규칙.
 *
 * <p>모두 기록 엔진의 기록(테이블 · 컬럼 · 테이블 관계 · 색인 · 테이블 제약 · 무결성 규칙)의 지금 버전을 읽는다. 상태 · 컬럼 수 · 이어진 요구 수 · 빠진
 * 것 셈은 저장하지 않고 조회 때 계산한다. 쓰기는 기록 연산을 그대로 쓴다(이 조회는 쓰지 않는다). 휴지통의 기록은 빠진다.
 */
@Service
public class DataDesignService {

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final String TABLE = "테이블";

  private static final Set<Integer> SIZES = Set.of(25, 50, 100);

  /** ERD 보기 — 논리 모델이면 「물리만」, 물리 모델이면 「논리만」 표지가 붙은 테이블 · 컬럼을 뺀다. 둘다(또는 빈 값)는 모두 */
  private static final Set<String> VIEWS = Set.of("논리", "물리", "둘다");

  private static final Set<String> STATES = Set.of("초안", "승인", "폐기");
  private static final Set<String> RULE_KINDS = Set.of("개체", "참조", "사용자 정의", "도메인");
  private static final Set<String> WHERES =
      Set.of("DB 제약", "DB 제약 + 서비스", "트리거", "서비스", "검사기", "없음", "DB 밖에서만 지킴");
  private static final Set<String> ONLY = Set.of("강제 위치 없음", "DB 밖에서만 지킴");
  private static final Set<String> COLUMN_MODES = Set.of("키", "모두", "없음");
  private static final Set<String> TABLE_SORTS = Set.of("no", "title", "subject");
  private static final Set<String> RULE_SORTS = Set.of("no", "title");

  private static final Pattern UUID_FORM =
      Pattern.compile(
          "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  private final DataDesignMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final JsonMapper json = JsonMapper.builder().build();

  DataDesignService(
      DataDesignMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  /** 테이블 목록 조건 */
  public record TableFilter(
      @Nullable String view,
      @Nullable String subject,
      @Nullable String store,
      @Nullable String state,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size) {}

  /** 무결성 규칙 조건 */
  public record RuleFilter(
      @Nullable String kind,
      @Nullable String where,
      @Nullable String only,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size) {}

  /** 테이블 정의서 — 테이블 목록(계약: get_projects_project_id_data_design_tables) */
  @Transactional(readOnly = true)
  public DesignPage tables(CurrentAccount current, UUID projectId, TableFilter filter) {
    visible(current, projectId);
    pageCheck(filter.page(), filter.size());
    oneOf(filter.view(), VIEWS, "/view");
    oneOf(filter.state(), STATES, "/state");
    if (filter.store() != null && !UUID_FORM.matcher(filter.store()).matches()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/store_id", "저장 위치는 기록 ID로 적습니다");
    }
    DesignQuery query =
        new DesignQuery(
            text(filter.search()),
            blankToNull(filter.subject()),
            filter.store(),
            filter.state(),
            null,
            null,
            null,
            orders(filter.sort(), TABLE_SORTS));
    List<DesignItem> items = new ArrayList<>();
    for (DesignRow row :
        mapper.tables(
            projectId, query, filter.size(), (long) (filter.page() - 1) * filter.size())) {
      items.add(item(row));
    }
    return new DesignPage(
        items,
        mapper.countTables(projectId, query),
        filter.page(),
        filter.size(),
        gaps(mapper.tableGaps(projectId)));
  }

  /** 테이블 하나의 본문(계약: get_records_record_id_table_detail) */
  @Transactional(readOnly = true)
  public TableDetail tableDetail(CurrentAccount current, UUID recordId, @Nullable String view) {
    scope.organization(current.organizationId());
    RecordHead head = mapper.head(recordId);
    if (head == null || !permissions.allowed(current, VIEW, head.projectId())) {
      audit.denied(current, VIEW, recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    oneOf(view, VIEWS, "/view");
    DesignRow table = mapper.table(head.projectId(), recordId);
    if (!head.kind().equals(TABLE) || table == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    List<UUID> ids = List.of(recordId);
    List<DesignItem> columns = items(mapper.columns(head.projectId(), ids));
    List<Referrer> referrers = new ArrayList<>();
    if (!columns.isEmpty()) {
      for (ColumnReferrer ref : mapper.referrers(columns.stream().map(DesignItem::id).toList())) {
        referrers.add(
            new Referrer(
                ref.columnId(),
                ref.fromId(),
                ref.fromKind(),
                ref.fromNo(),
                ref.fromTitle(),
                ref.fromField(),
                ref.fromLineId(),
                ref.toVersion()));
      }
    }
    return new TableDetail(
        item(table),
        columns,
        items(mapper.constraints(head.projectId(), recordId)),
        items(mapper.relations(head.projectId(), ids)),
        items(mapper.indexes(head.projectId(), recordId)),
        List.of(),
        referrers);
  }

  /** ERD — 주제 영역을 고르면 그 영역과 이웃(계약: get_projects_project_id_data_design_erd) */
  @Transactional(readOnly = true)
  public Erd erd(
      CurrentAccount current,
      UUID projectId,
      @Nullable String subject,
      @Nullable String columns,
      @Nullable String view) {
    visible(current, projectId);
    oneOf(view, VIEWS, "/view");
    oneOf(columns, COLUMN_MODES, "/columns");
    String mode = columns == null ? "키" : columns;
    String area = blankToNull(subject);
    @Nullable String hidden = "논리".equals(view) ? "물리만" : "물리".equals(view) ? "논리만" : null;
    List<DesignItem> tables =
        items(mapper.erdTables(projectId, area)).stream()
            .filter(table -> hidden == null || !hidden.equals(table.fieldValues().get("tbl.view")))
            .toList();
    Set<String> tableIds =
        tables.stream().map(table -> table.id().toString()).collect(Collectors.toSet());
    // 영역을 고르면 관계는 그 영역의 테이블에 닿는 것만 — 이웃 테이블끼리의 관계는 싣지 않는다
    @Nullable List<UUID> inArea =
        area == null
            ? null
            : tables.stream()
                .filter(table -> area.equals(table.fieldValues().get("tbl.subject")))
                .map(DesignItem::id)
                .toList();
    List<DesignItem> relations =
        inArea != null && inArea.isEmpty()
            ? List.of()
            : items(mapper.relations(projectId, inArea)).stream()
                .filter(relation ->
                    tableIds.contains(String.valueOf(relation.fieldValues().get("trl.parent")))
                        && tableIds.contains(
                            String.valueOf(relation.fieldValues().get("trl.child"))))
                .toList();
    @Nullable List<UUID> shownTables =
        area == null ? null : tables.stream().map(DesignItem::id).toList();
    List<DesignItem> shown =
        mode.equals("없음") || (shownTables != null && shownTables.isEmpty())
            ? List.of()
            : items(mapper.erdColumns(projectId, shownTables, mode.equals("키"))).stream()
                .filter(column ->
                    tableIds.contains(String.valueOf(column.fieldValues().get("col.table")))
                        && (hidden == null || !hidden.equals(column.fieldValues().get("col.view"))))
                .toList();
    return new Erd(tables, shown, withPairs(projectId, relations));
  }

  /**
   * 관계마다 컬럼 짝 — 관계에 적힌 짝이 있으면 그것(「기록」), 없으면 자식 테이블의 컬럼 가운데 참조 컬럼이 부모 테이블의 컬럼인 것을 컬럼 순서대로(「계산」), 그것도
   * 없으면 빈 목록. 저장하지 않는다
   */
  private List<DesignItem> withPairs(UUID projectId, List<DesignItem> relations) {
    if (relations.isEmpty()) {
      return relations;
    }
    Map<UUID, List<PairItem>> stored = new LinkedHashMap<>();
    for (StoredPair pair : mapper.storedPairs(relations.stream().map(DesignItem::id).toList())) {
      stored
          .computeIfAbsent(pair.relationId(), id -> new ArrayList<>())
          .add(new PairItem(pair.order(), pair.parentColumn(), pair.childColumn()));
    }
    List<UUID> children =
        relations.stream()
            .map(relation -> id(relation.fieldValues().get("trl.child")))
            .filter(java.util.Objects::nonNull)
            .distinct()
            .toList();
    List<ReferencePair> references =
        children.isEmpty() ? List.of() : mapper.referencePairs(projectId, children);
    List<DesignItem> result = new ArrayList<>(relations.size());
    for (DesignItem relation : relations) {
      List<PairItem> own = stored.get(relation.id());
      if (own != null) {
        result.add(relation.withPairs(own, "기록"));
        continue;
      }
      @Nullable UUID parent = id(relation.fieldValues().get("trl.parent"));
      @Nullable UUID child = id(relation.fieldValues().get("trl.child"));
      List<PairItem> computed = new ArrayList<>();
      for (ReferencePair reference : references) {
        if (reference.childTable().equals(child) && reference.parentTable().equals(parent)) {
          computed.add(
              new PairItem(computed.size(), reference.parentColumn(), reference.childColumn()));
        }
      }
      result.add(relation.withPairs(computed, computed.isEmpty() ? null : "계산"));
    }
    return result;
  }

  private static @Nullable UUID id(@Nullable Object value) {
    if (value == null) {
      return null;
    }
    try {
      return UUID.fromString(value.toString());
    } catch (IllegalArgumentException notId) {
      return null;
    }
  }

  /** 무결성 규칙(계약: get_projects_project_id_data_design_integrity_rules) */
  @Transactional(readOnly = true)
  public DesignPage rules(CurrentAccount current, UUID projectId, RuleFilter filter) {
    visible(current, projectId);
    pageCheck(filter.page(), filter.size());
    oneOf(filter.kind(), RULE_KINDS, "/kind");
    oneOf(filter.where(), WHERES, "/where");
    oneOf(filter.only(), ONLY, "/only");
    DesignQuery query =
        new DesignQuery(
            text(filter.search()),
            null,
            null,
            null,
            filter.kind(),
            filter.where(),
            filter.only(),
            orders(filter.sort(), RULE_SORTS));
    List<DesignItem> items = new ArrayList<>();
    for (DesignRow row :
        mapper.rules(projectId, query, filter.size(), (long) (filter.page() - 1) * filter.size())) {
      items.add(item(row));
    }
    return new DesignPage(
        items,
        mapper.countRules(projectId, query),
        filter.page(),
        filter.size(),
        gaps(mapper.ruleGaps(projectId)));
  }

  private void visible(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId) || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  private List<DesignItem> items(List<DesignRow> rows) {
    List<DesignItem> items = new ArrayList<>(rows.size());
    for (DesignRow row : rows) {
      items.add(item(row));
    }
    return items;
  }

  private DesignItem item(DesignRow row) {
    Map<String, Object> values =
        new LinkedHashMap<>(json.readValue(row.fieldValues(), new TypeReference<>() {}));
    Integer approved = row.approvedVersion();
    String state = approved == null ? "초안" : approved == row.version() ? "승인" : "승인 뒤 고침";
    return new DesignItem(
        row.id(),
        row.no(),
        row.title(),
        row.version(),
        state,
        approved,
        values,
        row.columnCount() == null ? null : row.description(),
        row.columnCount(),
        row.reqCount(),
        row.keyRole(),
        null,
        null);
  }

  private static Map<String, Integer> gaps(List<GapCount> counts) {
    Map<String, Integer> gaps = new LinkedHashMap<>();
    counts.forEach(count -> gaps.put(count.name(), count.count()));
    return gaps;
  }

  private static void pageCheck(int page, int size) {
    if (page < 1 || !SIZES.contains(size)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
  }

  private static @Nullable String text(@Nullable String search) {
    String text = blankToNull(search);
    if (text != null && text.length() > 200) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/q", "200자까지 적을 수 있습니다");
    }
    return text;
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  /** 정해진 값 가운데 하나 — 모르는 값은 조용히 무시하지 않고 거부한다(거른 것처럼 보이면 안 된다) */
  private static void oneOf(@Nullable String value, Set<String> allowed, String pointer) {
    if (value != null && !allowed.contains(value)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, pointer, "받지 않는 값입니다: " + value);
    }
  }

  private static List<DesignQuery.Order> orders(@Nullable String sort, Set<String> sortable) {
    List<DesignQuery.Order> orders = new ArrayList<>();
    if (sort == null || sort.isBlank()) {
      return orders;
    }
    for (String part : sort.split(",", -1)) {
      String token = part.strip();
      boolean descending = token.startsWith("-");
      String field = descending ? token.substring(1) : token;
      if (!sortable.contains(field) || orders.stream().anyMatch(o -> o.field().equals(field))) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/sort", "정렬할 수 없는 열입니다: " + field);
      }
      orders.add(new DesignQuery.Order(field, descending));
    }
    return orders;
  }
}
