package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.domain.PublicGate;
import dev.mlaa.admin.operator.domain.ServiceControlChange;
import dev.mlaa.admin.operator.domain.ServiceControlEvent;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.Changed;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.DailyLimit;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.Gate;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.GateItem;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.GateResult;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.HistoryItem;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.PublicApproval;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.PublicApprovalCreate;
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
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 서비스 관리의 가입 문 — 가입 문 · 하루 가입 상한 · 인증번호 하루 상한의 조회와 바꾸기.
 *
 * <p>판정은 둘 다 본다: 계정 종류가 서비스 관리자이고, 범위가 서비스인 역할 할당이 「공개 운영 제어」를 허용할 때만. 다른 계정 종류에는 없는 주소와 같은 답(404)을
 * 한다. 낮추는 바꿈(닫기 · 초대만으로 낮추기 · 상한 내리기)은 유효한 세션으로 바로, 올리는 바꿈(열기 · 상한 올리기)은 그 처리에 묶인 본인 패스키 다시 확인을
 * 거친다. 열림으로 바꾸면 공개 전 관문 확인 목록의 결과를 같은 처리로 공개 승인 기록에 남긴다. 사건 · 지금 값 · 공개 승인 기록은 DB 함수 하나가 한 처리로 쓰고,
 * 그 함수가 계정 종류 · 서비스 범위 할당을 표에서 다시 확인한다.
 */
@Service
public class ServiceControlService {

  static final String ACTION = "P-OP-SERVICE-CONTROL";
  static final String TARGET_KIND = "운영 제어";
  private static final String SERVICE_ADMIN = "서비스 관리자";
  private static final String GATE = "가입 문";
  private static final String OPEN = "열림";
  private static final String REDUCED = "줄임";
  private static final Set<String> RESULTS = Set.of("통과", REDUCED, "해당 없음");
  private static final List<String> GATE_ORDER = List.of("닫힘", "초대만", OPEN);
  private static final int HISTORY = 20;
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

  /** 주소의 제어 열쇠 → 운영 제어 이름 */
  private static final Map<String, String> CONTROLS =
      Map.of(
          "signup-gate", GATE,
          "signup-daily-limit", "하루 가입 상한",
          "code-daily-limit", "인증번호 하루 상한");

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final ServiceControlMapper mapper;
  private final SignupGateApi gates;
  private final AuthorizationPort permissions;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final AuditLog audit;
  private final DbScope scope;
  private final Clock clock;

  ServiceControlService(
      ServiceControlMapper mapper,
      SignupGateApi gates,
      AuthorizationPort permissions,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger,
      AuditLog audit,
      DbScope scope,
      Clock clock) {
    this.mapper = mapper;
    this.gates = gates;
    this.permissions = permissions;
    this.confirmations = confirmations;
    this.ledger = ledger;
    this.audit = audit;
    this.scope = scope;
    this.clock = clock;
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
    PublicApproval approval = null;
    for (ServiceControlEvent e : events) {
      String by = e.operatorId() == null ? null : names.get(e.operatorId());
      if (e.kind().equals("운영 제어 바꿈") && e.control() != null && e.value() != null) {
        history.add(
            new HistoryItem(e.id(), e.control(), e.previous(), e.value(), e.reason(), by, e.at()));
      } else if (e.kind().equals("공개 승인")) {
        approval =
            new PublicApproval(
                e.id(),
                e.at(),
                by,
                Objects.requireNonNullElse(e.env(), ""),
                Objects.requireNonNullElse(e.deployVersion(), ""),
                Objects.requireNonNullElse(e.summary(), ""),
                e.reason(),
                gateRows(e.gates()));
      }
    }
    return new ServiceControls(
        new Gate(
            Objects.requireNonNullElse(today.stored(), "닫힘"),
            today.effective(),
            today.publicApproved()),
        new DailyLimit(
            Objects.requireNonNullElse(today.signupDailyLimit(), ""),
            today.signupsToday(),
            today.signupLimitReachedToday()),
        new DailyLimit(
            Objects.requireNonNullElse(today.codeDailyLimit(), ""),
            today.codesToday(),
            today.codeLimitReachedToday()),
        approval,
        history,
        checklist());
  }

  /** 공개 전 관문 확인 목록 */
  static List<GateItem> checklist() {
    List<GateItem> items = new ArrayList<>();
    for (PublicGate g : PublicGate.values()) {
      items.add(new GateItem(g.key(), g.label(), g.criterion(), g.reducible()));
    }
    return items;
  }

  private List<ServiceControlEvent> history(CurrentAccount current) {
    try {
      return mapper.history(current.accountId(), HISTORY);
    } catch (DataAccessException e) {
      throw fromDatabase(current, e);
    }
  }

  private static List<GateResult> gateRows(@Nullable String json) {
    if (json == null || json.isBlank()) {
      return List.of();
    }
    try {
      return JSON.readValue(json, new TypeReference<List<GateResult>>() {});
    } catch (RuntimeException e) {
      return List.of();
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
    boolean opening = control.equals(GATE) && value.equals(OPEN);
    PublicApprovalCreate publicApproval = request.publicApproval();
    String gatesJson = null;
    if (opening) {
      if (publicApproval == null) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/public_approval", "열림으로 바꾸려면 공개 전 관문 확인 목록을 채워 주세요");
      }
      if (publicApproval.deployVersion().isBlank()) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, "/public_approval/deploy_version", "검증한 배포 버전을 적어 주세요");
      }
      gatesJson = gatesJson(publicApproval.gates());
    } else if (publicApproval != null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/public_approval", "공개 승인은 가입 문을 열림으로 바꿀 때만 보냅니다");
    }
    UUID approvalId = null;
    if (raises(control, base, value)) {
      // 올리는 바꿈 — 그 처리(제어 · 이전 값 · 새 값 · 사유 · 관문 줄)에 묶인 본인 패스키 다시 확인을 한 번 쓴다
      Map<String, Object> inputs = inputs(control, base, value, reason, gatesJson);
      confirmations.consume(
          current,
          request.approvalId(),
          new ConfirmationPort.Binding(ACTION, TARGET_KIND, null, 1, null, inputs),
          requestKey);
      approvalId = request.approvalId();
    }
    ServiceControlChange done;
    try {
      done =
          mapper.change(
              current.accountId(),
              control,
              base,
              value,
              reason,
              approvalId,
              opening ? Objects.requireNonNull(publicApproval).deployVersion().strip() : null,
              gatesJson);
    } catch (DataAccessException e) {
      throw fromDatabase(current, e);
    }
    audit.allowed(current, ACTION, done.eventId());
    return new Changed(done.eventId(), done.approvalEventId(), done.at());
  }

  /** 승인에 묶는 입력 — 화면이 같은 열쇠 · 같은 값으로 지문을 만든다 */
  static Map<String, Object> inputs(
      String control, String base, String value, String reason, @Nullable String gatesJson) {
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("control", control);
    inputs.put("base_value", base);
    inputs.put("value", value);
    inputs.put("reason", reason);
    inputs.put("gates", gatesJson);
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

  /**
   * 관문 줄을 검사하고 기록할 글(JSON)로 — 확인 목록의 관문마다 한 번씩, 결과는 통과 · 줄임 · 해당 없음, 줄임이면 넷 칸을 다 적고 다시 볼 날은 오늘 뒤,
   * 줄이지 못하는 관문은 줄임을 받지 않는다. 열쇠는 이름 차례로 적는다(화면이 같은 꼴로 지문을 만든다).
   */
  String gatesJson(List<GateResult> rows) {
    Set<String> seen = new HashSet<>();
    List<Map<String, String>> out = new ArrayList<>();
    LocalDate today = LocalDate.now(clock.withZone(SERVICE_ZONE));
    for (int i = 0; i < rows.size(); i++) {
      GateResult row = rows.get(i);
      String at = "/public_approval/gates/" + i;
      PublicGate gate =
          PublicGate.of(row.gate())
              .orElseThrow(() ->
                  MlaaException.field(
                      ErrorCode.VALUE_CHECK_FAILED, at + "/gate", "확인 목록에 없는 관문입니다"));
      if (!seen.add(gate.key())) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, at + "/gate", "같은 관문이 두 번 있습니다");
      }
      if (!RESULTS.contains(row.result())) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, at + "/result", "결과는 통과 · 줄임 · 해당 없음 가운데 하나입니다");
      }
      Map<String, String> line = new TreeMap<>();
      line.put("gate", gate.key());
      line.put("result", row.result());
      if (row.result().equals(REDUCED)) {
        if (!gate.reducible()) {
          throw MlaaException.field(
              ErrorCode.VALUE_CHECK_FAILED, at + "/result", gate.label() + "은 줄일 수 없는 관문입니다");
        }
        line.put("done", required(row.done(), at + "/done", "줄여서 한 것"));
        line.put("risk", required(row.risk(), at + "/risk", "남는 위험"));
        line.put("owner", required(row.owner(), at + "/owner", "책임자"));
        String reviewOn = required(row.reviewOn(), at + "/review_on", "다시 볼 날");
        try {
          if (!LocalDate.parse(reviewOn).isAfter(today)) {
            throw MlaaException.field(
                ErrorCode.VALUE_CHECK_FAILED, at + "/review_on", "다시 볼 날은 오늘 뒤의 날로 골라 주세요");
          }
        } catch (DateTimeParseException e) {
          throw MlaaException.field(
              ErrorCode.VALUE_CHECK_FAILED, at + "/review_on", "다시 볼 날의 꼴이 맞지 않습니다");
        }
        line.put("review_on", reviewOn);
      }
      out.add(line);
    }
    if (seen.size() != PublicGate.values().length) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/public_approval/gates", "확인 목록의 모든 관문에 결과를 골라 주세요");
    }
    return JSON.writeValueAsString(out);
  }

  private static String required(@Nullable String value, String field, String name) {
    if (value == null || value.isBlank()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, field, name + "을(를) 적어 주세요");
    }
    return value;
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
