package dev.mlaa.alm.design.screen.service;

import dev.mlaa.alm.design.screen.domain.ScreenListRow;
import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.ScreenRef;
import dev.mlaa.alm.design.screen.dto.ScreenListDtos.ScreenListItem;
import dev.mlaa.alm.design.screen.dto.ScreenListDtos.ScreenListPage;
import dev.mlaa.alm.design.screen.mapper.ScreenListMapper;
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

/**
 * 화면 목록 — 프로젝트의 화면을 화면마다 한 줄로(번호 · 이름 · 페이지 종류 · 부모 화면 · 상태 · 화면 설계서 유무).
 *
 * <p>상태와 화면 설계서 유무는 읽을 때 계산한다(저장하지 않음). 볼 권한이 없는 프로젝트 · 다른 조직의 프로젝트는 없는 것으로 답한다.
 */
@Service
public class ScreenListService {

  /** 「화면 설계서 없는 화면」만 */
  public static final String ONLY_NO_DESIGN = "화면 설계서 없음";

  private static final String VIEW = "P-VIEW-CONTENT";
  private static final Set<String> STATES = Set.of("초안", "승인", "승인 뒤 고침");
  private static final Set<String> SORTS = Set.of("no", "-no", "title");
  private static final Set<Integer> SIZES = Set.of(25, 50, 100);

  private final ScreenListMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;

  ScreenListService(
      ScreenListMapper mapper, AuthorizationPort permissions, AuditLog audit, DbScope scope) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional(readOnly = true)
  public ScreenListPage screens(
      CurrentAccount current,
      UUID projectId,
      @Nullable String search,
      @Nullable String pageKind,
      @Nullable String state,
      @Nullable String only,
      @Nullable String sort,
      int page,
      int size) {
    scope.organization(current.organizationId());
    if (!permissions.allowed(current, VIEW, projectId)) {
      audit.denied(current, VIEW, projectId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    String q = blankToNull(search);
    String kind = blankToNull(pageKind);
    String st = blankToNull(state);
    if (st != null && !STATES.contains(st)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/state", "상태는 초안 · 승인 · 승인 뒤 고침 가운데 하나입니다");
    }
    String o = blankToNull(only);
    if (o != null && !ONLY_NO_DESIGN.equals(o)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/only", "이 목록에서 아직 지원하지 않는 조건입니다");
    }
    String order = sort == null || sort.isBlank() ? "no" : sort;
    if (!SORTS.contains(order)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/sort", "정렬은 no · -no · title 가운데 하나입니다");
    }
    if (page < 1) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/page", "쪽은 1부터입니다");
    }
    if (!SIZES.contains(size)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/size", "쪽 크기는 25 · 50 · 100 가운데 하나입니다");
    }
    boolean noDesign = o != null;
    List<ScreenListItem> items =
        mapper.screens(projectId, q, kind, st, noDesign, order, size, (page - 1) * size).stream()
            .map(ScreenListService::item)
            .toList();
    return new ScreenListPage(
        items, mapper.countScreens(projectId, q, kind, st, noDesign), page, size);
  }

  private static ScreenListItem item(ScreenListRow row) {
    Integer approved = row.approvedVersion();
    String state = approved == null ? "초안" : approved == row.version() ? "승인" : "승인 뒤 고침";
    UUID parentId = row.parentId();
    String parentNo = row.parentNo();
    ScreenRef parent =
        parentId == null || parentNo == null
            ? null
            : new ScreenRef(parentId, parentNo, row.parentTitle(), row.parentExtNo());
    return new ScreenListItem(
        row.id(),
        row.no(),
        row.title(),
        row.extNo(),
        row.pageKind(),
        parent,
        state,
        row.version(),
        row.changedAt(),
        row.designId());
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
