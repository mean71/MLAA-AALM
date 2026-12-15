package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.config.ReportProperties;
import dev.mlaa.admin.operator.domain.ProblemReportCount;
import dev.mlaa.admin.operator.domain.ProblemReportRow;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportItem;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportPage;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportSubmit;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportSubmitted;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.StatusChange;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.StatusChanged;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.StatusCount;
import dev.mlaa.admin.operator.mapper.ProblemReportMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 제품 안 문제 보고 — 로그인한 사람이 보내고, 서비스 관리자가 접수 목록을 보고 처리 상태를 바꾼다.
 *
 * <p>보내기: 사람 세션만. 보낸 글은 보낸 사람의 조직 줄로 쌓인다. 한 계정이 하루(서비스 날짜)에 보낼 수 있는 수에 상한이 있고, 비밀값 모양이 든 글은 받지 않는다.
 * 같은 요청 번호로 다시 보내면 처음 것과 같은 답을 한다(새 줄 없음). 저장하는 내용은 보내기 전에 화면이 보인 전송본과 같다 — 내용 뒤에 보던 화면의 주소 한 줄.
 *
 * <p>접수 목록 · 처리 상태: 판정은 둘 다 본다 — 계정 종류가 서비스 관리자이고, 범위가 서비스인 역할 할당이 「문의 접수 · 처리 상태 · 답변」을 허용할 때만. 다른
 * 계정 종류에는 없는 주소와 같은 답(404)을 한다. 조직을 가로지르는 읽기 · 바꾸기는 DB 함수로만 닿고 함수가 같은 판정을 표에서 다시 한다. 조직의 기획 내용은 읽지
 * 않는다. 상태 바꿈은 문의마다 조직 밖 사건 한 줄로 남는다.
 */
@Service
public class ProblemReportService {

  static final String SUBMIT = "P-REPORT-SUBMIT";
  static final String HANDLE = "P-OP-REPORT-HANDLE";

  /** 요청 수 셈의 묶음 이름 */
  static final String BUCKET = "문제 보고 보내기(계정)";

  /** 저장하는 내용(전송본)의 길이 상한 */
  static final int MAX_TEXT = 20000;

  /** 전송본에서 보던 화면의 주소 줄 앞에 붙는 글 */
  static final String PAGE_LINE = "보던 화면: ";

  static final String GENERAL = "일반 문의";
  static final String IDEA = "개선 의견";
  static final String RECEIVED = "접수됨";
  static final String OPEN = "열린 것";

  private static final String SERVICE_ADMIN = "서비스 관리자";
  private static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");
  private static final List<String> STATUSES = List.of(RECEIVED, "확인 중", "답함", "닫힘");
  private static final String CLOSED = "닫힘";
  private static final Set<Integer> SIZES = Set.of(25, 50, 100);
  private static final String STATUS_FILTER = "status:";
  private static final int MAX_BROWSER = 500;

  /** 비밀값 모양 — 키 · 토큰 · 개인 키 꼴 */
  private static final List<Pattern> SECRETS =
      List.of(
          Pattern.compile("-----BEGIN [A-Z ]*PRIVATE KEY-----"),
          Pattern.compile("\\b(AKIA|ASIA)[0-9A-Z]{16}\\b"),
          Pattern.compile("\\bgh[pousr]_[A-Za-z0-9]{36,}"),
          Pattern.compile("\\bgithub_pat_[A-Za-z0-9_]{40,}"),
          Pattern.compile("\\bsk-[A-Za-z0-9_-]{20,}"),
          Pattern.compile("\\bxox[abprs]-[A-Za-z0-9-]{10,}"),
          Pattern.compile("\\bAIza[0-9A-Za-z_-]{35}\\b"),
          Pattern.compile("\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}"),
          Pattern.compile("(?i)\\bbearer\\s+[A-Za-z0-9._~+/-]{30,}=*"));

  private final ProblemReportMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final ReportProperties properties;
  private final Clock clock;

  ProblemReportService(
      ProblemReportMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      ReportProperties properties,
      Clock clock) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.properties = properties;
    this.clock = clock;
  }

  // ---------------------------------------------------------------- 보내기

  @Transactional
  public ReportSubmitted submit(
      CurrentAccount current, ReportSubmit request, @Nullable String userAgent) {
    return AuditLog.attempt(
        audit, current, SUBMIT, request.requestId(), () -> submitWork(current, request, userAgent));
  }

  private ReportSubmitted submitWork(
      CurrentAccount current, ReportSubmit request, @Nullable String userAgent) {
    if (!current.human()) {
      audit.denied(current, SUBMIT, request.requestId(), DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "사람이 직접 합니다").audited();
    }
    scope.organization(current.organizationId());
    UUID id = request.requestId();
    OffsetDateTime before = mapper.sentAt(id, current.accountId());
    if (before != null) {
      return new ReportSubmitted(id, RECEIVED, before);
    }
    String kind = request.kind() == null ? GENERAL : request.kind();
    if (!kind.equals(GENERAL) && !kind.equals(IDEA)) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/kind", "종류 값이 맞지 않습니다");
    }
    String title = request.title().strip();
    String text = finalCopy(request.body(), request.page());
    noSecret("/title", title);
    noSecret("/body", text);
    // DB가 담는 정밀도(마이크로초)로 맞춘다 — 같은 요청 번호로 다시 보냈을 때 같은 시각이 나가도록
    OffsetDateTime now = OffsetDateTime.now(clock).truncatedTo(ChronoUnit.MICROS);
    int hits =
        mapper.hit(BUCKET, hasher.keyed("rate-account", current.accountId().toString()), today());
    if (hits > properties.perAccountDay()) {
      throw new MlaaException(ErrorCode.RATE_LIMITED, "오늘 보낼 수 있는 문제 보고 수를 넘었습니다 — 내일 다시 보내 주세요");
    }
    int inserted =
        mapper.insert(
            id,
            current.organizationId(),
            current.accountId(),
            current.memberId(),
            kind,
            title,
            text,
            properties.serviceVersion(),
            blankToNull(request.webVersion()),
            clip(blankToNull(userAgent), MAX_BROWSER),
            blankToNull(request.region()),
            now);
    if (inserted != 1) {
      // 다른 사람이 이미 쓴 번호 — 누구 것인지는 알리지 않는다
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/request_id", "요청 번호를 새로 만들어 다시 보내 주세요");
    }
    audit.allowed(current, SUBMIT, id);
    return new ReportSubmitted(id, RECEIVED, now);
  }

  /** 한도에 걸린 요청이 다시 보낼 수 있을 때까지 남은 초 — 다음 서비스 날짜의 시작까지 */
  public long retryAfterSeconds() {
    ZonedDateTime now = ZonedDateTime.now(clock).withZoneSameInstant(SERVICE_ZONE);
    ZonedDateTime next = now.toLocalDate().plusDays(1).atStartOfDay(SERVICE_ZONE);
    return Math.max(1, Duration.between(now, next).toSeconds());
  }

  /** 저장하는 전송본 — 내용 뒤에 보던 화면의 주소 한 줄(화면이 보내기 전에 보인 것과 같은 글) */
  static String finalCopy(String body, @Nullable String page) {
    String content = body.strip();
    String path = blankToNull(page);
    if (path != null) {
      if (!path.startsWith("/") || path.contains("#") || path.chars().anyMatch(c -> c < 0x20)) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/page", "화면 주소의 꼴이 맞지 않습니다");
      }
      content = content + "\n\n" + PAGE_LINE + path;
    }
    if (content.length() > MAX_TEXT) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/body", "내용은 화면 주소를 더해 " + MAX_TEXT + "자까지입니다");
    }
    return content;
  }

  private static void noSecret(String field, String text) {
    for (Pattern secret : SECRETS) {
      if (secret.matcher(text).find()) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED, field, "비밀값처럼 보이는 글이 있어 보낼 수 없습니다 — 그 부분을 빼 주세요");
      }
    }
  }

  private OffsetDateTime today() {
    return ZonedDateTime.now(clock)
        .withZoneSameInstant(SERVICE_ZONE)
        .toLocalDate()
        .atStartOfDay(SERVICE_ZONE)
        .toOffsetDateTime();
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static @Nullable String clip(@Nullable String value, int max) {
    return value == null || value.length() <= max ? value : value.substring(0, max);
  }

  // ---------------------------------------------------------------- 접수 목록

  @Transactional(readOnly = true)
  public ReportPage list(
      CurrentAccount current, @Nullable List<String> filter, int page, int size) {
    return AuditLog.attempt(
        audit, current, HANDLE, null, () -> listWork(current, filter, page, size));
  }

  private ReportPage listWork(
      CurrentAccount current, @Nullable List<String> filter, int page, int size) {
    entry(current);
    String status = statusOf(filter);
    if (page < 1 || !SIZES.contains(size)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
    }
    Map<String, Long> byStatus = new HashMap<>();
    List<ProblemReportRow> rows;
    try {
      for (ProblemReportCount count : mapper.counts(current.accountId())) {
        byStatus.put(count.status(), count.total());
      }
      rows = mapper.page(current.accountId(), status, size, (long) (page - 1) * size);
    } catch (DataAccessException e) {
      throw refused(current, e);
    }
    List<StatusCount> counts =
        STATUSES.stream().map(s -> new StatusCount(s, byStatus.getOrDefault(s, 0L))).toList();
    long total =
        counts.stream()
            .filter(c ->
                status == null
                    || (status.equals(OPEN)
                        ? !c.status().equals(CLOSED)
                        : c.status().equals(status)))
            .mapToLong(StatusCount::total)
            .sum();
    List<ReportItem> items =
        rows.stream()
            .map(row ->
                new ReportItem(
                    row.id(),
                    row.kind(),
                    row.title(),
                    row.body(),
                    row.status(),
                    row.at(),
                    row.reporterName(),
                    row.serviceVersion(),
                    row.webVersion(),
                    row.browser(),
                    row.region()))
            .toList();
    return new ReportPage(items, total, page, size, counts);
  }

  /** 거르는 조건 — 상태 하나(status:값)만 받는다. 「열린 것」은 닫힘이 아닌 것 */
  private static @Nullable String statusOf(@Nullable List<String> filter) {
    if (filter == null || filter.isEmpty()) {
      return null;
    }
    if (filter.size() == 1 && filter.get(0).startsWith(STATUS_FILTER)) {
      String status = filter.get(0).substring(STATUS_FILTER.length());
      if (status.equals(OPEN) || STATUSES.contains(status)) {
        return status;
      }
    }
    throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "목록 조건의 값이 맞지 않습니다");
  }

  // ---------------------------------------------------------------- 처리 상태

  @Transactional
  public StatusChanged changeStatus(CurrentAccount current, StatusChange request) {
    return AuditLog.attempt(audit, current, HANDLE, null, () -> changeStatusWork(current, request));
  }

  private StatusChanged changeStatusWork(CurrentAccount current, StatusChange request) {
    entry(current);
    if (!STATUSES.contains(request.status())) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/status", "처리 상태 값이 맞지 않습니다");
    }
    Set<UUID> ids = new LinkedHashSet<>(request.ids());
    OffsetDateTime now = OffsetDateTime.now(clock);
    List<UUID> changed;
    try {
      changed =
          mapper.setStatus(
              current.accountId(),
              ids.stream().map(UUID::toString).collect(Collectors.joining(",")),
              request.status(),
              now);
    } catch (DataAccessException e) {
      throw refused(current, e);
    }
    changed.forEach(id -> audit.allowed(current, HANDLE, id));
    return new StatusChanged(request.status(), changed, ids.size() - changed.size(), now);
  }

  // ---------------------------------------------------------------- 판정

  /** 서비스 관리 입구 — 다른 계정 종류에는 없는 주소와 같은 답, 서비스 관리자 계정이면 서비스 범위 할당으로 판정(없으면 403 · 거부 감사). 사람 세션만. */
  private void entry(CurrentAccount current) {
    scope.organization(current.organizationId());
    if (!current.kind().equals(SERVICE_ADMIN) || !current.human()) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, HANDLE, null);
  }

  /** DB 함수가 권한을 다시 확인해 거절한 경우만 403으로 바꾼다 — 그 밖의 DB 오류는 그대로 */
  private RuntimeException refused(CurrentAccount current, DataAccessException e) {
    if ("MLA01".equals(sqlState(e))) {
      audit.denied(current, HANDLE, null, DenyReason.ACTION_NOT_PERMITTED);
      return new MlaaException(ErrorCode.ACTION_NOT_PERMITTED).audited();
    }
    return e;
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
