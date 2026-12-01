package dev.mlaa.foundation.approval.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.approval.domain.ConsumableApproval;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort.Binding;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** 승인 번호를 받는 모든 쓰기의 공통 경계 — 사람 주체 · 대상 · 판 · 입력 지문 · 한 번 사용을 검사한다. */
class ConfirmationServiceTests {
  private static final UUID ACCOUNT = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID ORG = UUID.fromString("00000000-0000-7000-8000-000000000002");
  private static final UUID LINK = UUID.fromString("00000000-0000-7000-8000-000000000003");
  private static final UUID PROJECT = UUID.fromString("00000000-0000-7000-8000-000000000004");
  private static final UUID TARGET = UUID.fromString("00000000-0000-7000-8000-000000000005");
  private static final UUID APPROVAL = UUID.fromString("00000000-0000-7000-8000-000000000006");
  private static final UUID OTHER = UUID.fromString("00000000-0000-7000-8000-000000000007");
  private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");
  private static final OffsetDateTime APPROVED_AT =
      OffsetDateTime.ofInstant(NOW, ZoneOffset.UTC).minusMinutes(1);
  private static final Map<String, Object> INPUTS = Map.of("subject_id", "s", "role_ver", 1);

  private final CurrentAccount human =
      CurrentAccount.humanSession(ACCOUNT, ORG, LINK, ACCOUNT, ACCOUNT, "작업");
  private final ApprovalMapper mapper = mock(ApprovalMapper.class);
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final AuditLog audit = mock(AuditLog.class);
  private final CodeHasher hasher = mock(CodeHasher.class);
  private final ConfirmationService service =
      new ConfirmationService(mapper, permissions, audit, hasher, Clock.fixed(NOW, ZoneOffset.UTC));
  private final Binding binding = new Binding("P-GRANT", "역할 할당", TARGET, 1, PROJECT, INPUTS);

  @BeforeEach
  void 준비() {
    // 지문은 정렬한 입력 JSON의 바이트 그대로로 둔다 — 서버가 다시 계산한 값과 비교되는지만 본다
    when(hasher.plain(any()))
        .thenAnswer(call -> call.<String>getArgument(0).getBytes(StandardCharsets.UTF_8));
  }

  private static String digestOf(Map<String, Object> inputs) {
    String canonical = JsonMapper.builder().build().writeValueAsString(new TreeMap<>(inputs));
    return HexFormat.of().formatHex(canonical.getBytes(StandardCharsets.UTF_8));
  }

  private static ConsumableApproval approval(
      String kind,
      int version,
      String action,
      @Nullable String digest,
      OffsetDateTime at,
      boolean used,
      boolean activeLink) {
    return new ConsumableApproval(
        kind,
        TARGET,
        version,
        ACCOUNT,
        ACCOUNT,
        LINK,
        PROJECT,
        action,
        digest,
        at,
        used,
        activeLink);
  }

  private static ConsumableApproval granted() {
    return approval("역할 할당", 1, "P-GRANT", digestOf(INPUTS), APPROVED_AT, false, true);
  }

  @Test
  void 결속이_모두_맞으면_한_번_사용으로_기록한다() {
    when(mapper.consumable(APPROVAL)).thenReturn(granted());
    when(mapper.consume(APPROVAL, ORG, "P-GRANT", "key", TARGET, 1)).thenReturn(1);
    service.consume(human, APPROVAL, binding, "key");
    verify(mapper).consume(APPROVAL, ORG, "P-GRANT", "key", TARGET, 1);
    verify(audit, never()).denied(any(CurrentAccount.class), any(), any(), any());
  }

  @Test
  void 프로젝트_연결_주체는_사람의_승인_번호를_받아도_검사_전에_거부한다() {
    when(mapper.consumable(APPROVAL)).thenReturn(granted());
    CurrentAccount agent =
        new CurrentAccount(
            ACCOUNT, ORG, LINK, ACCOUNT, null, "작업", PrincipalKind.PROJECT_CONNECTION, OTHER);
    for (Runnable call :
        new Runnable[] {
          () -> service.verify(agent, APPROVAL, binding),
          () -> service.consume(agent, APPROVAL, binding, "key")
        }) {
      assertThatThrownBy(call::run)
          .isInstanceOfSatisfying(
              MlaaException.class,
              e -> {
                assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED);
                assertThat(e.isAudited()).isTrue();
              });
    }
    verify(audit, times(2)).denied(agent, "P-GRANT", TARGET, DenyReason.ACTION_NOT_PERMITTED);
    verify(mapper, never()).consumable(any());
    verify(mapper, never()).consume(any(), any(), any(), any(), any(), anyInt());
    verifyNoInteractions(permissions);
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"다른 대상", "다른 판", "다른 입력", "지문 없음", "이미 사용", "연결 해제", "다른 행위", "기한 지남", "승인 번호 없음"})
  void 결속이_하나라도_어긋나면_사용_없이_거부하고_거부_감사를_남긴다(String broken) {
    Binding asked =
        switch (broken) {
          case "다른 대상" -> new Binding("P-GRANT", "역할 할당", OTHER, 1, PROJECT, INPUTS);
          case "다른 판" -> new Binding("P-GRANT", "역할 할당", TARGET, 2, PROJECT, INPUTS);
          case "다른 입력" ->
              new Binding("P-GRANT", "역할 할당", TARGET, 1, PROJECT, Map.of("subject_id", "x"));
          default -> binding;
        };
    ConsumableApproval stored =
        switch (broken) {
          case "지문 없음" -> approval("역할 할당", 1, "P-GRANT", null, APPROVED_AT, false, true);
          case "이미 사용" ->
              approval("역할 할당", 1, "P-GRANT", digestOf(INPUTS), APPROVED_AT, true, true);
          case "연결 해제" ->
              approval("역할 할당", 1, "P-GRANT", digestOf(INPUTS), APPROVED_AT, false, false);
          case "다른 행위" ->
              approval("역할 할당", 1, "P-APPROVER-GRANT", digestOf(INPUTS), APPROVED_AT, false, true);
          case "기한 지남" ->
              approval(
                  "역할 할당",
                  1,
                  "P-GRANT",
                  digestOf(INPUTS),
                  APPROVED_AT.minusMinutes(30),
                  false,
                  true);
          default -> granted();
        };
    when(mapper.consumable(APPROVAL)).thenReturn(stored);
    UUID approvalId = broken.equals("승인 번호 없음") ? null : APPROVAL;
    assertThatThrownBy(() -> service.consume(human, approvalId, asked, "key"))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.VALUE_CHECK_FAILED));
    verify(mapper, never()).consume(any(), any(), any(), any(), any(), anyInt());
    verify(audit).denied(eq(human), eq("P-GRANT"), eq(asked.targetId()), isNull());
  }

  @Test
  void 같은_승인의_두_번째_사용은_조건부_삽입이_막아_거부한다() {
    when(mapper.consumable(APPROVAL)).thenReturn(granted());
    when(mapper.consume(APPROVAL, ORG, "P-GRANT", "key-2", TARGET, 1)).thenReturn(0);
    assertThatThrownBy(() -> service.consume(human, APPROVAL, binding, "key-2"))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.VALUE_CHECK_FAILED));
  }

  @Test
  void 변경_요청의_승인은_영향_지문에_묶이고_지문만_다르면_409_영향_칸이며_다른_어긋남은_422다() {
    Map<String, Object> seen = Map.of("impact_fingerprint", "a".repeat(64));
    Map<String, Object> moved = Map.of("impact_fingerprint", "b".repeat(64));
    Binding unbound = new Binding("P-BASELINE-CHANGE", "변경 요청", TARGET, 1, PROJECT, null);
    when(mapper.consumable(APPROVAL))
        .thenReturn(
            approval("변경 요청", 1, "P-BASELINE-CHANGE", digestOf(seen), APPROVED_AT, false, true));

    // 잠금 전: 지문을 뺀 결속은 통과한다
    service.verifyExceptInputs(human, APPROVAL, unbound);
    // 잠금 뒤: 다시 계산한 지문이 같으면 통과, 다르면 409 + 칸 경로 /impact_fingerprint + 거부 감사
    service.verifyInputs(
        human, APPROVAL, new Binding("P-BASELINE-CHANGE", "변경 요청", TARGET, 1, PROJECT, seen));
    assertThatThrownBy(() ->
            service.verifyInputs(
                human,
                APPROVAL,
                new Binding("P-BASELINE-CHANGE", "변경 요청", TARGET, 1, PROJECT, moved)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> {
              assertThat(e.errorCode()).isEqualTo(ErrorCode.VERSION_CONFLICT);
              assertThat(e.errors())
                  .extracting(MlaaException.FieldIssue::field)
                  .containsExactly("/impact_fingerprint");
              assertThat(e.isAudited()).isTrue();
            });
    verify(audit).denied(human, "P-BASELINE-CHANGE", TARGET, DenyReason.VERSION_MISMATCH);
    // 지문 밖의 어긋남(다른 대상)은 지금처럼 422 「승인을 다시 받아 주세요」
    assertThatThrownBy(() ->
            service.verifyExceptInputs(
                human,
                APPROVAL,
                new Binding("P-BASELINE-CHANGE", "변경 요청", OTHER, 1, PROJECT, null)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.VALUE_CHECK_FAILED));
    // 지문 없는 옛 승인은 지문을 묶는 반영에 쓰이지 않는다
    when(mapper.consumable(APPROVAL))
        .thenReturn(approval("변경 요청", 1, "P-BASELINE-CHANGE", null, APPROVED_AT, false, true));
    assertThatThrownBy(() ->
            service.verifyInputs(
                human,
                APPROVAL,
                new Binding("P-BASELINE-CHANGE", "변경 요청", TARGET, 1, PROJECT, seen)))
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.VERSION_CONFLICT));
  }
}
