package dev.mlaa.foundation.approval.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalCreate;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ChallengeCreate;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PasskeyPort;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import java.time.Clock;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 승인의 생성(도전값 · 승인)은 사람 세션 주체만 한다 — 계정 종류가 「작업」이어도 프로젝트 연결은 거부한다. */
class ApprovalPrincipalTests {
  private static final UUID ID = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID CONNECTION = UUID.fromString("00000000-0000-7000-8000-000000000009");

  private final ApprovalMapper mapper = mock(ApprovalMapper.class);
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final PasskeyPort passkeys = mock(PasskeyPort.class);
  private final AuditLog audit = mock(AuditLog.class);
  private final ApprovalService service =
      new ApprovalService(
          mapper,
          permissions,
          passkeys,
          audit,
          mock(DbScope.class),
          Clock.systemUTC(),
          mock(RecordApprovalRequestService.class),
          mock(dev.mlaa.foundation.records.api.RecordAccess.class),
          mock(dev.mlaa.global.port.ImpactPreviewPort.class),
          mock(dev.mlaa.global.common.CodeHasher.class),
          mock(dev.mlaa.global.port.ProjectStatePort.class));
  private final CurrentAccount agent =
      new CurrentAccount(ID, ID, ID, ID, null, "작업", PrincipalKind.PROJECT_CONNECTION, CONNECTION);

  private static void notPermitted(Runnable call) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED));
  }

  @Test
  void 프로젝트_연결은_도전값을_열지_못한다() {
    notPermitted(
        () -> service.open(agent, new ChallengeCreate("요구", ID, 1, null, null, null, null, null)));
    verifyNoInteractions(passkeys, permissions);
    verify(mapper, never())
        .insertChallenge(any(), any(), any(), any(), anyInt(), any(), any(), any(), any());
    verify(audit).denied(agent, "P-BASELINE-CHANGE", ID, DenyReason.ACTION_NOT_PERMITTED);
  }

  @Test
  void 프로젝트_연결은_사람이_연_도전값으로도_승인하지_못한다() {
    notPermitted(() -> service.approve(agent, new ApprovalCreate("00", null, null, null)));
    verifyNoInteractions(passkeys, permissions);
    verify(mapper, never())
        .insertApproval(any(), any(), any(), any(), anyInt(), anyBoolean(), any(), any(), any());
    verify(audit).denied(agent, "P-BASELINE-CHANGE", null, DenyReason.ACTION_NOT_PERMITTED);
  }

  @Test
  void 주체_종류와_세션_연결의_짝이_맞지_않으면_문맥을_만들지_못한다() {
    assertThatThrownBy(() ->
            new CurrentAccount(
                ID, ID, ID, ID, ID, "작업", PrincipalKind.PROJECT_CONNECTION, CONNECTION))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() ->
            new CurrentAccount(ID, ID, ID, ID, ID, "작업", PrincipalKind.HUMAN_SESSION, CONNECTION))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(CurrentAccount.humanSession(ID, ID, ID, ID, ID, "작업").human()).isTrue();
  }
}
