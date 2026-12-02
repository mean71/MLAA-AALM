package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.domain.ServiceControlChange;
import dev.mlaa.admin.operator.domain.ServiceControlEvent;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.Changed;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.DailyLimit;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.Gate;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.HistoryItem;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ServiceControlUpdate;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ServiceControls;
import dev.mlaa.admin.operator.mapper.ServiceControlMapper;
import dev.mlaa.foundation.account.api.SignupGateApi;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서비스 관리의 가입 문 — 가입 문 · 하루 가입 상한 · 인증번호 하루 상한의 조회와 바꾸기.
 *
 * <p>판정은 둘 다 본다: 계정 종류가 서비스 관리자이고, 범위가 서비스인 역할 할당이 「공개 운영 제어」를 허용할 때만. 다른 계정 종류에는 없는 주소와 같은 답(404)을
 * 한다. 낮추는 바꿈(닫기 · 초대만으로 낮추기 · 상한 내리기)은 유효한 세션으로 바로, 올리는 바꿈(열기 · 상한 올리기)은 그 처리에 묶인 본인 패스키 다시 확인을
 * 거친다(열기도 같다). 사건 · 지금 값은 DB 함수 하나가 한 처리로 쓰고, 그 함수가 계정 종류 · 서비스 범위 할당을 표에서 다시 확인한다.
 */
@Service
public class ServiceControlService {

  static final String ACTION = "P-OP-SERVICE-CONTROL";
  static final String TARGET_KIND = "운영 제어";
  private static final String SERVICE_ADMIN = "서비스 관리자";
  private static final String GATE = "가입 문";
  private static final List<String> GATE_ORDER = List.of("닫힘", "초대만", "열림");
  private static final int HISTORY = 20;

  /** 주소의 제어 열쇠 → 운영 제어 이름 */
  private static final Map<String, String> CONTROLS =
      Map.of(
          "signup-gate", GATE,
          "signup-daily-limit", "하루 가입 상한",
          "code-daily-limit", "인증번호 하루 상한");

  private final ServiceControlMapper mapper;
  private final SignupGateApi gates;
  private final AuthorizationPort permissions;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final AuditLog audit;
  private final DbScope scope;

  ServiceControlService(
      ServiceControlMapper mapper,
      SignupGateApi gates,
      AuthorizationPort permissions,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger,
      AuditLog audit,
      DbScope scope) {
    this.mapper = mapper;
    this.gates = gates;
    this.permissions = permissions;
    this.confirmations = confirmations;
    this.ledger = ledger;
    this.audit = audit;
    this.scope = scope;
  }

  // ---------------------------------------------------------------- 조회

  @Transactional(readOnly = true)
  public ServiceControls read(CurrentAccount current) {
    return AuditLog.attempt(audit, current, ACTION, null, () -> readWork(current));
  }

  private ServiceControls readWork(CurrentAccount current) {
    entry(current);
    SignupGateApi.Today today = gates.today();
    List<ServiceControlEvent> events = history(current);
    Set<UUID> operators = new HashSet<>();
    events.stream()
        .map(ServiceControlEvent::operatorId)
        .filter(Objects::nonNull)
        .forEach(operators::add);
    Map<UUID, String> names = gates.accountNames(operators);
    List<HistoryItem> history = new ArrayList<>();
    for (ServiceControlEvent e : events) {
      String by = e.operatorId() == null ? null : names.get(e.operatorId());
      if (e.kind().equals("운영 제어 바꿈") && e.control() != null && e.value() != null) {
        history.add(
            new HistoryItem(e.id(), e.control(), e.previous(), e.value(), e.reason(), by, e.at()));
      }
    }
    return new ServiceControls(
        new Gate(Objects.requireNonNullElse(today.stored(), "닫힘"), today.effective()),
        new DailyLimit(
            Objects.requireNonNullElse(today.signupDailyLimit(), ""),
            today.signupsToday(),
            today.signupLimitReachedToday()),
        new DailyLimit(
            Objects.requireNonNullElse(today.codeDailyLimit(), ""),
            today.codesToday(),
            today.codeLimitReachedToday()),
        history);
  }

  private List<ServiceControlEvent> history(CurrentAccount current) {
    try {
      return mapper.history(current.accountId(), HISTORY);
    } catch (DataAccessException e) {
      throw fromDatabase(current, e);
    }
  }

  // ---------------------------------------------------------------- 바꾸기

  @Transactional
  public Changed change(
      CurrentAccount current,
      String controlKey,
      ServiceControlUpdate request,
      RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        null,
        () -> {
          entry(current);
          Changed earlier = ledger.begin(current, requestKey, Changed.class);
          if (earlier != null) {
            // 같은 요청이 다시 와도 권한은 지금 판정한다(entry)
            return earlier;
          }
          Changed result = changeWork(current, controlKey, request, requestKey.value());
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  private Changed changeWork(
      CurrentAccount current, String controlKey, ServiceControlUpdate request, String requestKey) {
    String control = CONTROLS.get(controlKey);
    if (control == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String base = request.baseValue();
    String value = request.value();
    String reason = request.reason();
    if (reason.isBlank()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/reason", "사유를 적어 주세요");
    }
    checkValue(control, value);
    if (value.equals(base)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/value", "바뀐 것이 없습니다");
    }
    UUID approvalId = null;
    if (raises(control, base, value)) {
      // 올리는 바꿈 — 그 처리(제어 · 이전 값 · 새 값 · 사유)에 묶인 본인 패스키 다시 확인을 한 번 쓴다
      Map<String, Object> inputs = inputs(control, base, value, reason);
      confirmations.consume(
          current,
          request.approvalId(),
          new ConfirmationPort.Binding(ACTION, TARGET_KIND, null, 1, null, inputs),
          requestKey);
      approvalId = request.approvalId();
    }
    ServiceControlChange done;
    try {
      done = mapper.change(current.accountId(), control, base, value, reason, approvalId);
    } catch (DataAccessException e) {
      throw fromDatabase(current, e);
    }
    audit.allowed(current, ACTION, done.eventId());
    return new Changed(done.eventId(), done.at());
  }

  /** 승인에 묶는 입력 — 화면이 같은 열쇠 · 같은 값으로 지문을 만든다 */
  static Map<String, Object> inputs(String control, String base, String value, String reason) {
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("control", control);
    inputs.put("base_value", base);
    inputs.put("value", value);
    inputs.put("reason", reason);
    return inputs;
  }

  /** 올리는 바꿈인가 — 이전 값 → 새 값의 순서로(닫힘 < 초대만 < 열림 · 상한 작음 < 큼). 이전 값을 셀 수 없으면 올리는 쪽으로 본다 */
  static boolean raises(String control, String base, String value) {
    if (control.equals(GATE)) {
      int from = GATE_ORDER.indexOf(base);
      return from < 0 || GATE_ORDER.indexOf(value) > from;
    }
    try {
      return Long.parseLong(value) > Long.parseLong(base);
    } catch (NumberFormatException e) {
      return true;
    }
  }

  private static void checkValue(String control, String value) {
    if (control.equals(GATE)) {
      if (!GATE_ORDER.contains(value)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/value", "가입 문은 열림 · 초대만 · 닫힘 가운데 하나입니다");
      }
    } else if (!value.matches("[0-9]{1,9}")) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/value", "0 이상의 수로 적어 주세요");
    }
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

  /** 함수의 거부를 까닭대로 — 권한(감사에 거부) · 그 사이 다른 바꿈 · 값 */
  private MlaaException fromDatabase(CurrentAccount current, DataAccessException e) {
    String state = sqlState(e);
    String message = e.getMostSpecificCause().getMessage();
    if ("MLA01".equals(state)) {
      audit.denied(current, ACTION, null, DenyReason.ACTION_NOT_PERMITTED);
      return new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, firstLine(message)).audited();
    }
    if ("MLA02".equals(state)) {
      return new MlaaException(ErrorCode.VERSION_CONFLICT, "그 사이 다른 바꿈이 있었습니다 — 다시 읽어 주세요");
    }
    if ("MLA03".equals(state)) {
      return new MlaaException(ErrorCode.VALUE_CHECK_FAILED, firstLine(message));
    }
    throw e;
  }

  private static @Nullable String sqlState(Throwable e) {
    for (Throwable t = e; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }

  /** 서버 오류 글의 첫 줄에서 「ERROR: 」 앞머리를 뗀다 */
  private static String firstLine(@Nullable String message) {
    if (message == null) {
      return "";
    }
    String line = message.lines().findFirst().orElse("");
    return line.startsWith("ERROR: ") ? line.substring("ERROR: ".length()) : line;
  }
}
