package dev.mlaa.admin.operator.service;

import dev.mlaa.admin.operator.dto.LegalDocumentDtos.LegalDocumentPublish;
import dev.mlaa.admin.operator.dto.LegalDocumentDtos.LegalDocumentPublished;
import dev.mlaa.admin.operator.mapper.LegalNoticeEventMapper;
import dev.mlaa.foundation.account.api.LegalDocumentApi;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서비스 관리의 고지 문서 — 이용약관 · 개인정보 처리방침 · 운영 고지의 새 버전 게시.
 *
 * <p>판정: 계정 종류가 서비스 관리자이고 범위가 서비스인 역할 할당이 「고지 문서 게시」를 허용할 때만(다른 계정 종류에는 없는 주소와 같은 답). 게시는 그 처리(문서 ·
 * 시행일 · 바뀐 요지 · 전문)에 묶인 본인 패스키 다시 확인을 한 번 쓴다. 버전 줄 · 조직 밖 사건 · 승인 소비 · 감사가 한 트랜잭션이다. 게시한 버전은 고치거나
 * 지우지 않는다 — 바꿀 때는 다음 버전.
 */
@Service
public class LegalDocumentPublishService {

  static final String ACTION = "P-OP-LEGAL-DOC";
  static final String TARGET_KIND = "고지 게시";
  private static final String SERVICE_ADMIN = "서비스 관리자";

  private final LegalDocumentApi documents;
  private final LegalNoticeEventMapper events;
  private final AuthorizationPort permissions;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final AuditLog audit;
  private final DbScope scope;

  LegalDocumentPublishService(
      LegalDocumentApi documents,
      LegalNoticeEventMapper events,
      AuthorizationPort permissions,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger,
      AuditLog audit,
      DbScope scope) {
    this.documents = documents;
    this.events = events;
    this.permissions = permissions;
    this.confirmations = confirmations;
    this.ledger = ledger;
    this.audit = audit;
    this.scope = scope;
  }

  @Transactional
  public LegalDocumentPublished publish(
      CurrentAccount current, LegalDocumentPublish request, RequestLedgerPort.Key requestKey) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        null,
        () -> {
          entry(current);
          LegalDocumentPublished earlier =
              ledger.begin(current, requestKey, LegalDocumentPublished.class);
          if (earlier != null) {
            // 같은 요청이 다시 와도 권한은 지금 판정한다(entry)
            return earlier;
          }
          LegalDocumentPublished result = publishWork(current, request, requestKey.value());
          ledger.complete(current, requestKey, result);
          return result;
        });
  }

  private LegalDocumentPublished publishWork(
      CurrentAccount current, LegalDocumentPublish request, String requestKey) {
    LocalDate effectiveDate;
    try {
      effectiveDate = LocalDate.parse(request.effectiveDate());
    } catch (DateTimeParseException e) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/effective_date", "날짜 꼴이 아닙니다");
    }
    if (request.summary().isBlank()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/summary", "바뀐 요지를 적어 주세요");
    }
    if (request.body().isBlank()) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/body", "전문을 적어 주세요");
    }
    if (request.approvalId() == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/approval_id", "게시는 본인 패스키 다시 확인이 필요합니다");
    }
    confirmations.consume(
        current,
        request.approvalId(),
        new ConfirmationPort.Binding(
            ACTION,
            TARGET_KIND,
            null,
            1,
            null,
            inputs(
                request.kind(),
                request.effectiveDate(),
                request.summary(),
                request.body(),
                request.isAdverse())),
        requestKey);
    LegalDocumentApi.Published published =
        documents.publish(
            request.kind(), request.body(), effectiveDate, request.summary(), request.isAdverse());
    UUID eventId = Ids.next();
    events.insert(
        eventId,
        current.accountId(),
        request.summary(),
        published.postedAt(),
        "문서=%s;버전=%d;시행=%s;불리한 변경=%s;승인=%s"
            .formatted(
                published.kind(),
                published.version(),
                published.effectiveAt(),
                published.adverse() ? "예" : "아니요",
                request.approvalId()));
    audit.allowed(current, ACTION, eventId);
    return new LegalDocumentPublished(
        published.kind(),
        published.version(),
        published.effectiveAt(),
        published.postedAt(),
        published.adverse(),
        eventId);
  }

  /** 승인에 묶는 입력 — 화면이 같은 열쇠 · 같은 값으로 지문을 만든다(전문은 UTF-8 SHA-256 16진 글로, 불리한 변경은 참 · 거짓) */
  static Map<String, Object> inputs(
      String kind, String effectiveDate, String summary, String body, boolean adverse) {
    Map<String, Object> inputs = new LinkedHashMap<>();
    inputs.put("adverse", adverse);
    inputs.put("kind", kind);
    inputs.put("effective_date", effectiveDate);
    inputs.put("summary", summary);
    inputs.put("body_sha256", sha256(body));
    return inputs;
  }

  private static String sha256(String text) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  /** 서비스 관리 입구 — 다른 계정 종류에는 없는 주소와 같은 답, 서비스 관리자 계정이면 서비스 범위 할당으로 판정. 사람 세션만 */
  private void entry(CurrentAccount current) {
    scope.organization(current.organizationId());
    if (!current.kind().equals(SERVICE_ADMIN) || !current.human()) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, ACTION, null);
  }
}
