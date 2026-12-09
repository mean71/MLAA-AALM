package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.domain.SignupInvitationEvent;
import dev.mlaa.admin.operator.domain.SignupInvitationRow;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationCreate;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationCreated;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationItem;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationPage;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationRevoke;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationRevoked;
import dev.mlaa.admin.operator.mapper.SignupInvitationMapper;
import dev.mlaa.foundation.account.api.SignupGateApi;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PublicLinks;
import dev.mlaa.global.port.AuthorizationPort;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서비스 관리의 가입 초대 — 목록 · 만들기 · 회수.
 *
 * <p>판정은 둘 다 본다: 계정 종류가 서비스 관리자이고, 범위가 서비스인 역할 할당이 「가입 초대 발급 · 회수」를 허용할 때만. 다른 계정 종류에는 없는 주소와 같은
 * 답(404)을 한다. 초대 코드의 원문은 만든 응답에만 싣고 해시만 남긴다. 초대는 한 번만 쓰이고(가입이 쓴다) 기한이 있으며, 안 쓰인 초대만 회수한다. 발급 · 회수는
 * 초대 줄과 같은 처리로 조직 밖 사건에 남기고, 목록의 만든 때 · 회수 이유는 그 사건에서 읽는다(초대 사건 읽기 함수).
 */
@Service
public class SignupInvitationService {

  static final String ACTION = "P-OP-INVITE";

  /** 기한 정책 값 — 가장 길게 만든 날부터 30일 */
  static final int MAX_DAYS = 30;

  private static final String SERVICE_ADMIN = "서비스 관리자";
  private static final String ISSUED = "가입 초대 발급";
  private static final String REVOKED = "가입 초대 회수";
  private static final String STOPPED = "중지";
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");
  private static final Set<String> STATUSES = Set.of("안 쓰임", "쓰임", "기한 지남", "회수됨");
  private static final Set<Integer> SIZES = Set.of(25, 50, 100);
  private static final String STATUS_FILTER = "status:";

  private final SignupInvitationMapper mapper;
  private final SignupGateApi accounts;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final PublicLinks links;
  private final DbScope scope;
  private final Clock clock;

  SignupInvitationService(
      SignupInvitationMapper mapper,
      SignupGateApi accounts,
      AuthorizationPort permissions,
      AuditLog audit,
      CodeHasher hasher,
      PublicLinks links,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.accounts = accounts;
    this.permissions = permissions;
    this.audit = audit;
    this.hasher = hasher;
    this.links = links;
    this.scope = scope;
    this.clock = clock;
  }

  // ---------------------------------------------------------------- 목록

  @Transactional(readOnly = true)
  public InvitationPage list(
      CurrentAccount current, @Nullable List<String> filter, int page, int size) {
    return AuditLog.attempt(
        audit, current, ACTION, null, () -> listWork(current, filter, page, size));
  }

  private InvitationPage listWork(
      CurrentAccount current, @Nullable List<String> filter, int page, int size) {
    entry(current);
    String status = statusOf(filter);
    if (page < 1 || !SIZES.contains(size)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    List<SignupInvitationRow> rows = mapper.page(status, now, size, (long) (page - 1) * size);
    Map<UUID, OffsetDateTime> createdAt = new HashMap<>();
    Map<UUID, String> revokeReason = new HashMap<>();
    if (!rows.isEmpty()) {
      String ids = rows.stream().map(row -> row.id().toString()).collect(Collectors.joining(","));
      for (SignupInvitationEvent event : events(current, ids)) {
        if (event.kind().equals(ISSUED)) {
          createdAt.put(event.invitationId(), event.at());
        } else if (event.kind().equals(REVOKED) && event.reason() != null) {
          revokeReason.put(event.invitationId(), event.reason());
        }
      }
    }
    Set<UUID> issuers = new HashSet<>();
    rows.forEach(row -> issuers.add(row.issuerId()));
    Map<UUID, String> names = accounts.accountNames(issuers);
    List<InvitationItem> items =
        rows.stream()
            .map(row ->
                new InvitationItem(
                    row.id(),
                    row.memo(),
                    row.status(),
                    createdAt.get(row.id()),
                    row.expire(),
                    row.usedAt(),
                    row.revokedAt(),
                    revokeReason.get(row.id()),
                    names.get(row.issuerId())))
            .toList();
    return new InvitationPage(items, mapper.count(status, now), page, size);
  }

  /** 거르는 조건 — 상태 하나(status:값)만 받는다 */
  private static @Nullable String statusOf(@Nullable List<String> filter) {
    if (filter == null || filter.isEmpty()) {
      return null;
    }
    if (filter.size() == 1 && filter.get(0).startsWith(STATUS_FILTER)) {
      String status = filter.get(0).substring(STATUS_FILTER.length());
      if (STATUSES.contains(status)) {
        return status;
      }
    }
    throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
  }

  private List<SignupInvitationEvent> events(CurrentAccount current, String ids) {
    try {
      return mapper.events(current.accountId(), ids);
    } catch (DataAccessException e) {
      if ("MLA01".equals(sqlState(e))) {
        audit.denied(current, ACTION, null, DenyReason.ACTION_NOT_PERMITTED);
        throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED).audited();
      }
      throw e;
    }
  }

  // ---------------------------------------------------------------- 만들기

  @Transactional
  public InvitationCreated create(CurrentAccount current, InvitationCreate request) {
    return AuditLog.attempt(audit, current, ACTION, null, () -> createWork(current, request));
  }

  private InvitationCreated createWork(CurrentAccount current, InvitationCreate request) {
    entry(current);
    if (STOPPED.equals(mapper.newInvitationControl())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "신규 초대가 멈춰 있어 초대를 만들 수 없습니다");
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    LocalDate today = now.atZoneSameInstant(SERVICE_ZONE).toLocalDate();
    LocalDate until = request.expiresOn();
    if (until.isBefore(today) || until.isAfter(today.plusDays(MAX_DAYS))) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/expires_on", "기한은 오늘부터 30일 뒤까지 고를 수 있습니다");
    }
    // 기한 = 고른 날(서비스 날짜)의 끝
    OffsetDateTime expire = until.plusDays(1).atStartOfDay(SERVICE_ZONE).toOffsetDateTime();
    String memo =
        request.memo() == null || request.memo().isBlank() ? null : request.memo().strip();
    UUID id = Ids.next();
    String code = hasher.randomToken();
    mapper.insert(id, hasher.plain(code), expire, current.accountId(), memo);
    mapper.insertEvent(Ids.next(), ISSUED, current.accountId(), ACTION, id, null, now);
    audit.allowed(current, ACTION, id);
    return new InvitationCreated(id, code, links.signupInvitation(code), expire);
  }

  // ---------------------------------------------------------------- 회수

  @Transactional
  public InvitationRevoked revoke(
      CurrentAccount current, UUID invitationId, InvitationRevoke request) {
    return AuditLog.attempt(
        audit, current, ACTION, invitationId, () -> revokeWork(current, invitationId, request));
  }

  private InvitationRevoked revokeWork(
      CurrentAccount current, UUID invitationId, InvitationRevoke request) {
    entry(current);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (mapper.revoke(invitationId, now) != 1) {
      SignupInvitationRow row = mapper.one(invitationId, now);
      if (row == null) {
        throw new MlaaException(ErrorCode.NOT_VISIBLE);
      }
      throw new MlaaException(
          ErrorCode.VERSION_CONFLICT, "회수할 수 없는 초대입니다 — 지금 상태: " + row.status());
    }
    mapper.insertEvent(
        Ids.next(),
        REVOKED,
        current.accountId(),
        ACTION,
        invitationId,
        request.reason().strip(),
        now);
    audit.allowed(current, ACTION, invitationId);
    return new InvitationRevoked(invitationId, now);
  }

  // ---------------------------------------------------------------- 판정

  /** 서비스 관리 입구 — 다른 계정 종류에는 없는 주소와 같은 답, 서비스 관리자 계정이면 서비스 범위 할당으로 판정(없으면 403 · 거부 감사). 사람 세션만. */
  private void entry(CurrentAccount current) {
    scope.organization(current.organizationId());
    if (!current.kind().equals(SERVICE_ADMIN) || !current.human()) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, ACTION, null);
  }

  private static @Nullable String sqlState(Throwable e) {
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }
}
