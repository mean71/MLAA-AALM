package dev.mlaa.alm.design.interfaces.service;

import dev.mlaa.alm.design.interfaces.domain.InterfaceQuery;
import dev.mlaa.alm.design.interfaces.domain.RecordPlace;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.ErrorCodeItem;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.ErrorCodePage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.InterfaceDetail;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.InterfaceSummary;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.LinkItem;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.LinkPage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.OperationItem;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.OperationPage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.QueryItem;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.QueryPage;
import dev.mlaa.alm.design.interfaces.mapper.InterfaceMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 인터페이스 설계 조회 — 프로젝트의 API · API 칸 · 오류 코드 · 조회 정의를 읽기만 한다. 쓰기는 기록 연산(일괄 쓰기 포함)을 그대로 쓴다.
 *
 * <p>짝(API → 조회 정의의 「쓰는 조회」 추적 링크) · 칸 수 · 오류 코드 수 · 쓰는 경로 수 · 보이는 상태는 저장하지 않고 조회 때 계산한다. 판정은 프로젝트의
 * 내용 보기 하나 — 볼 수 없는 프로젝트 · 다른 조직 · 없는 기록은 404.
 */
@Service
public class InterfaceService {

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final Set<Integer> SIZES = Set.of(25, 50, 100);
  private static final Set<String> METHODS = Set.of("GET", "POST", "PUT", "PATCH", "DELETE");
  private static final Set<String> PAIRS = Set.of("있음", "없음");

  private final InterfaceMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final JsonMapper json = JsonMapper.builder().build();

  InterfaceService(
      InterfaceMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public InterfaceSummary summary(CurrentAccount current, UUID projectId) {
    visibleProject(current, projectId);
    return json.readValue(mapper.summary(projectId), InterfaceSummary.class);
  }

  @Transactional(readOnly = true)
  public OperationPage operations(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable String method,
      @Nullable String tag,
      @Nullable String pair,
      int page,
      int size) {
    visibleProject(current, projectId);
    InterfaceQuery query = query(search, method, tag, pair, page, size);
    List<OperationItem> items =
        mapper.operations(projectId, query, size, offset(page, size)).stream()
            .map(row -> json.readValue(row, OperationItem.class))
            .toList();
    return new OperationPage(items, mapper.countOperations(projectId, query), page, size);
  }

  @Transactional(readOnly = true)
  public QueryPage queries(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable String pair,
      int page,
      int size) {
    visibleProject(current, projectId);
    InterfaceQuery query = query(search, null, null, pair, page, size);
    List<QueryItem> items =
        mapper.queries(projectId, query, size, offset(page, size)).stream()
            .map(row -> json.readValue(row, QueryItem.class))
            .toList();
    return new QueryPage(items, mapper.countQueries(projectId, query), page, size);
  }

  @Transactional(readOnly = true)
  public ErrorCodePage errorCodes(CurrentAccount current, UUID projectId, int page, int size) {
    visibleProject(current, projectId);
    query(null, null, null, null, page, size);
    List<ErrorCodeItem> items =
        mapper.errorCodes(projectId, size, offset(page, size)).stream()
            .map(row -> json.readValue(row, ErrorCodeItem.class))
            .toList();
    return new ErrorCodePage(items, mapper.countErrorCodes(projectId), page, size);
  }

  /** 인터페이스 하나 — API 기록이 아니면 422, 볼 수 없으면 404 */
  @Transactional(readOnly = true)
  public InterfaceDetail detail(CurrentAccount current, UUID recordId) {
    RecordPlace place = visible(current, recordId, DETAIL_KINDS);
    return json.readValue(mapper.detail(recordId, place.projectId()), InterfaceDetail.class);
  }

  /** 인터페이스(API) · 외부 연계 하나의 이어진 기록 — 위쪽(up) · 아래쪽(down), 쪽 나누기 */
  @Transactional(readOnly = true)
  public LinkPage links(CurrentAccount current, UUID recordId, String side, int page, int size) {
    if (!side.equals("up") && !side.equals("down")) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/side", "up 또는 down이어야 합니다");
    }
    query(null, null, null, null, page, size);
    RecordPlace place = visible(current, recordId, LINK_KINDS);
    boolean up = side.equals("up");
    List<LinkItem> items =
        mapper.links(recordId, place.projectId(), up, size, offset(page, size)).stream()
            .map(row -> json.readValue(row, LinkItem.class))
            .toList();
    return new LinkPage(items, mapper.countLinks(recordId, place.projectId(), up), page, size);
  }

  /** 인터페이스 하나를 읽는 종류 */
  private static final Set<String> DETAIL_KINDS = Set.of("API");

  /** 이어진 기록을 읽는 종류 — 내놓는 인터페이스와 바깥에서 쓰는 외부 연계 */
  private static final Set<String> LINK_KINDS = Set.of("API", "외부 연계");

  private RecordPlace visible(CurrentAccount current, UUID recordId, Set<String> kinds) {
    scope.organization(current.organizationId());
    RecordPlace place = mapper.place(recordId);
    if (place == null || !permissions.allowed(current, VIEW, place.projectId())) {
      audit.denied(current, VIEW, recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    if (!kinds.contains(place.kind())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED,
          "/record_id",
          kinds.size() == 1 ? "인터페이스(API) 기록이 아닙니다" : "인터페이스(API) · 외부 연계 기록이 아닙니다");
    }
    return place;
  }

  private void visibleProject(CurrentAccount current, UUID projectId) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId) || !permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
  }

  /** 목록 조건 — 모르는 값은 거부한다(조용히 무시하면 거른 것처럼 보인다) */
  private static InterfaceQuery query(
      @Nullable String search,
      @Nullable String method,
      @Nullable String tag,
      @Nullable String pair,
      int page,
      int size) {
    String text = blank(search);
    if (page < 1 || !SIZES.contains(size) || (text != null && text.length() > 200)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    String m = blank(method);
    if (m != null && !METHODS.contains(m)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/method", "받지 않는 메서드입니다");
    }
    String p = blank(pair);
    if (p != null && !PAIRS.contains(p)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/pair", "짝은 있음 · 없음만 받습니다");
    }
    String t = blank(tag);
    if (t != null && t.length() > 200) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "묶음 이름은 200자까지입니다");
    }
    return new InterfaceQuery(text, m, t, p);
  }

  private static @Nullable String blank(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static long offset(int page, int size) {
    return (long) (page - 1) * size;
  }
}
