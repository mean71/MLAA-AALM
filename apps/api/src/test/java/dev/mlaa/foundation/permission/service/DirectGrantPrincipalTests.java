package dev.mlaa.foundation.permission.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.permission.dto.DirectGrantDtos.DirectGrantCreate;
import dev.mlaa.foundation.permission.mapper.DirectGrantMapper;
import dev.mlaa.foundation.permission.mapper.RoleGrantMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.DirectGrantPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 계정에 권한을 직접 켜고 끄는 것은 사람 세션 주체만 한다 — 계정 종류가 「작업」이어도 프로젝트 연결(에이전트)은 거부한다. */
class DirectGrantPrincipalTests {
  private static final UUID ID = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID OTHER = UUID.fromString("00000000-0000-7000-8000-000000000002");
  private static final UUID CONNECTION = UUID.fromString("00000000-0000-7000-8000-000000000009");

  private final DirectGrantMapper mapper = mock(DirectGrantMapper.class);
  private final RoleGrantMapper grants = mock(RoleGrantMapper.class);
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final ConfirmationPort confirmations = mock(ConfirmationPort.class);
  private final RequestLedgerPort ledger = mock(RequestLedgerPort.class);
  private final DirectGrantService service =
      new DirectGrantService(
          mapper,
          grants,
          permissions,
          mock(AuditLog.class),
          mock(DbScope.class),
          confirmations,
          ledger);
  private final CurrentAccount agent =
      new CurrentAccount(ID, ID, ID, ID, null, "작업", PrincipalKind.PROJECT_CONNECTION, CONNECTION);
  private final RequestLedgerPort.Key key =
      RequestLedgerPort.Key.of("k", "post_org_action_grants", 201, "x");

  private void notPermitted(Runnable call) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            MlaaException.class,
            e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.ACTION_NOT_PERMITTED));
    // 권한 판정 · 승인 소비 · 요청 장부 · 줄 넣기 어느 것도 하지 않는다
    verifyNoInteractions(mapper, grants, permissions, confirmations, ledger);
  }

  @Test
  void 프로젝트_연결_주체는_켜지_못한다() {
    notPermitted(() ->
        service.grant(
            agent,
            new DirectGrantCreate(OTHER, "P-PROJECT-CREATE", "조직", null, UUID.randomUUID()),
            key));
  }

  @Test
  void 프로젝트_연결_주체는_끄지_못한다() {
    notPermitted(() -> service.revoke(agent, OTHER, UUID.randomUUID(), key));
  }

  @Test
  void 프로젝트_연결_주체는_계정_발급에_실어서도_켜지_못한다() {
    notPermitted(() ->
        service.grantOnIssue(
            agent,
            OTHER,
            new DirectGrantPort.Wanted("P-PROJECT-CREATE", "조직", null),
            "/action_grants/0"));
  }
}
