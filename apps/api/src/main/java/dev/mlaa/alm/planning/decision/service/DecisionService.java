package dev.mlaa.alm.planning.decision.service;

import dev.mlaa.alm.planning.api.DecisionDtos.DecisionItem;
import dev.mlaa.alm.planning.api.DecisionDtos.DecisionPage;
import dev.mlaa.alm.planning.api.DecisionDtos.Linked;
import dev.mlaa.alm.planning.api.DecisionReads;
import dev.mlaa.alm.planning.decision.domain.DecisionQuery;
import dev.mlaa.alm.planning.decision.domain.DecisionRow;
import dev.mlaa.alm.planning.decision.mapper.DecisionMapper;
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
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 의사결정 기록 목록 — 결정의 지금 판에 저장하지 않는 값을 얹어 낸다.
 *
 * <p>보이는 상태(제안 · 승인 · 반려 · 폐기)의 「승인」은 지금 판이 승인본이라는 사실에서, 대체 표시(일부 대체 · 전부 대체 · 대체 예정)는 결정 사이의 「대체」
 * 추적 링크와 대상 조항에서 조회 때 계산한다. 쓰기(만들기 · 고치기 · 채택 · 변경 요청)는 기록 엔진의 연산을 그대로 쓴다. 휴지통의 결정은 빠진다.
 */
@Service
public class DecisionService implements DecisionReads {

  private static final String VIEW = "P-VIEW-CONTENT";

  private static final Set<String> STATUSES = Set.of("제안", "승인", "반려", "폐기");
  private static final Set<String> SUPERSEDED = Set.of("일부 대체", "전부 대체", "대체 예정", "없음");

  /** 열 규칙을 받는 열 */
  private static final Set<String> FILTERS = Set.of("dec.status", "dec.owner", "superseded");

  private static final Set<String> SORTABLE =
      Set.of("no", "title", "version", "dec.date", "dec.status", "record_version_at");

  private static final Pattern UUID_FORM =
      Pattern.compile(
          "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  private final DecisionMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final JsonMapper json = JsonMapper.builder().build();

  DecisionService(
      DecisionMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Override
  @Transactional(readOnly = true)
  public DecisionPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      int page,
      int size) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId) || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    String text = search == null || search.isBlank() ? null : search.strip();
    if (page < 1 || !Set.of(25, 50, 100).contains(size) || (text != null && text.length() > 200)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    DecisionQuery query = new DecisionQuery(text, rules(filter), orders(sort));
    List<DecisionItem> items = new ArrayList<>();
    for (DecisionRow row : mapper.decisions(projectId, query, size, (long) (page - 1) * size)) {
      items.add(item(row));
    }
    return new DecisionPage(items, mapper.countDecisions(projectId, query), page, size);
  }

  private DecisionItem item(DecisionRow row) {
    Map<String, Object> values =
        new LinkedHashMap<>(json.readValue(row.fieldValues(), new TypeReference<>() {}));
    values.put("dec.status", row.status());
    Integer approved = row.approvedVersion();
    String state =
        row.status().equals("폐기")
            ? "폐기"
            : approved == null ? "초안" : approved == row.version() ? "승인" : "승인 뒤 고침";
    return new DecisionItem(
        row.id(),
        row.no(),
        row.title(),
        row.version(),
        approved,
        state,
        values,
        row.superseded(),
        linked(row.replaces()),
        linked(row.replacedBy()),
        linked(row.requirements()));
  }

  private List<Linked> linked(String array) {
    return json.readValue(array, new TypeReference<List<Linked>>() {});
  }

  /** 열 규칙 — 「열:연산:값」, 연산은 eq · ne · in(값은 쉼표로 여럿). 모르는 열 · 연산 · 값은 거부한다(조용히 무시하면 거른 것처럼 보인다) */
  private static List<DecisionQuery.Rule> rules(@Nullable List<String> filter) {
    List<DecisionQuery.Rule> rules = new ArrayList<>();
    if (filter == null) {
      return rules;
    }
    for (String given : filter) {
      if (given == null || given.isBlank()) {
        continue;
      }
      String[] parts = given.split(":", 3);
      if (parts.length != 3 || !FILTERS.contains(parts[0])) {
        throw invalidFilter("거를 수 없는 열 규칙입니다: " + given);
      }
      String column = parts[0];
      String operator = parts[1];
      if (!Set.of("eq", "ne", "in").contains(operator)) {
        throw invalidFilter("받지 않는 연산입니다: " + operator);
      }
      List<String> values = new ArrayList<>();
      for (String value :
          operator.equals("in") ? parts[2].split(",", -1) : new String[] {parts[2]}) {
        boolean known =
            switch (column) {
              case "dec.status" -> STATUSES.contains(value);
              case "superseded" -> SUPERSEDED.contains(value);
              default -> UUID_FORM.matcher(value).matches();
            };
        if (!known) {
          throw invalidFilter("받지 않는 값입니다: " + value);
        }
        values.add(column.equals("dec.owner") ? value.toLowerCase(Locale.ROOT) : value);
      }
      rules.add(new DecisionQuery.Rule(column, operator.equals("ne"), List.copyOf(values)));
    }
    return rules;
  }

  private static List<DecisionQuery.Order> orders(@Nullable String sort) {
    List<DecisionQuery.Order> orders = new ArrayList<>();
    if (sort == null || sort.isBlank()) {
      return orders;
    }
    for (String part : sort.split(",", -1)) {
      String token = part.strip();
      boolean descending = token.startsWith("-");
      String field = descending ? token.substring(1) : token;
      if (!SORTABLE.contains(field) || orders.stream().anyMatch(o -> o.field().equals(field))) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/sort", "정렬할 수 없는 열입니다: " + field);
      }
      orders.add(new DecisionQuery.Order(field, descending));
    }
    return orders;
  }

  private static MlaaException invalidFilter(String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/filter", detail);
  }
}
