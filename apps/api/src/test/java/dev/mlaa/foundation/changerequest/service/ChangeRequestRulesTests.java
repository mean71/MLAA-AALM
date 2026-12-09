package dev.mlaa.foundation.changerequest.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.domain.ChangeLine;
import dev.mlaa.foundation.changerequest.domain.ChangeRequestRow;
import dev.mlaa.foundation.changerequest.mapper.ChangeRequestMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 혼합 판정은 전체 대상 잠금 뒤, 기록 저장과 승인 소비 앞에서 끝나야 한다. */
class ChangeRequestRulesTests {
  @ParameterizedTest
  @ValueSource(ints = {1, 2})
  void 승인본과_초안이_섞이면_모두_잠근_뒤_저장과_승인_소비_전에_거부한다(int latestVersion) {
    UUID draft = UUID.fromString("00000000-0000-7000-8000-000000000001");
    UUID approved = UUID.fromString("00000000-0000-7000-8000-000000000002");
    UUID id = UUID.fromString("00000000-0000-7000-8000-000000000003");
    CurrentAccount current = CurrentAccount.humanSession(id, id, id, id, id, "작업");
    ChangeRequestMapper mapper = mock(ChangeRequestMapper.class);
    RecordAccess records = mock(RecordAccess.class);
    AuthorizationPort permissions = mock(AuthorizationPort.class);
    AuditLog audit = mock(AuditLog.class);
    DbScope scope = mock(DbScope.class);
    ConfirmationPort confirmations = mock(ConfirmationPort.class);
    OffsetDateTime now = OffsetDateTime.now(java.time.ZoneOffset.UTC);
    when(mapper.forUpdate(id))
        .thenReturn(
            new ChangeRequestRow(id, id, id, null, now, null, null, null, null, null, false));
    when(permissions.allowed(current, "P-VIEW-CONTENT", id)).thenReturn(true);
    // 조회 순서와 달라도 잠금 순서는 ID 오름차순이다.
    when(mapper.lines(id))
        .thenReturn(
            List.of(
                new ChangeLine(id, approved, latestVersion, "title", "\"승인본 수정\""),
                new ChangeLine(id, draft, 1, "title", "\"초안 수정\"")));
    when(records.find(approved, null))
        .thenReturn(
            new RecordAccess.Snapshot(
                approved,
                id,
                "요구",
                latestVersion,
                latestVersion,
                1,
                false,
                "승인본",
                Map.of(),
                "P-REQ-WRITE",
                null,
                null));
    when(records.find(draft, null))
        .thenReturn(
            new RecordAccess.Snapshot(
                draft, id, "요구", 1, 1, null, false, "초안", Map.of(), "P-REQ-WRITE", null, null));
    ChangeRequestService service =
        new ChangeRequestService(
            mapper,
            records,
            permissions,
            audit,
            scope,
            confirmations,
            mock(RequestLedgerPort.class),
            mock(ImpactPreviewService.class),
            mock(dev.mlaa.global.port.ProjectStatePort.class));

    assertThatThrownBy(() ->
            service.applyRequest(
                current, id, id, RequestLedgerPort.Key.of("request-key", "apply", 200)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            failure ->
                org.assertj.core.api.Assertions.assertThat(failure.errorCode())
                    .isEqualTo(ErrorCode.VALUE_CHECK_FAILED));

    var binding = new ConfirmationPort.Binding("P-BASELINE-CHANGE", "변경 요청", id, 1, id, null);
    var order = inOrder(confirmations, records, audit);
    // 승인 결속(영향 지문 뺀 것)은 효과 없이 먼저 확인하고, 지문 대조와 소비는 혼합 판정 뒤로 미룬다
    order.verify(confirmations).verifyExceptInputs(current, id, binding);
    order.verify(records).lock(draft);
    order.verify(records).lock(approved);
    order.verify(records).find(approved, null);
    order.verify(records).find(draft, null);
    order.verify(audit).denied(current, "P-BASELINE-CHANGE", id, null);
    verify(records, never()).writeFromChangeRequest(any(), any(), anyInt(), any(), anyMap(), any());
    verify(mapper, never()).markApplied(any(), any(), any());
    verify(confirmations, never()).consume(any(), any(), any(), any());
    verify(audit, never()).allowed(any(AuditActor.class), any(AuditEntry.class));
    verify(audit, never()).allowed(any(CurrentAccount.class), any(), any());
  }
}
