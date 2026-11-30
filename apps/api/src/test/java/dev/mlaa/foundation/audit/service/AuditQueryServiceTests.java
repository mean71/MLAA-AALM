package dev.mlaa.foundation.audit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 감사 조회 권한과 목록·건수의 내용 보기 범위를 함께 검증한다. */
class AuditQueryServiceTests {
  private final AuditLogMapper mapper = mock(AuditLogMapper.class);
  private final AuthorizationPort permissions = mock(AuthorizationPort.class);
  private final DbScope scope = mock(DbScope.class);
  private final AuditQueryService service = new AuditQueryService(mapper, permissions, scope);
  private final UUID id = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private final CurrentAccount current = CurrentAccount.humanSession(id, id, id, id, id, "작업");

  @Test
  void 감사_권한을_먼저_확인하고_없으면_자료를_읽지_않는다() {
    doThrow(new MlaaException(ErrorCode.ACTION_NOT_PERMITTED))
        .when(permissions)
        .require(current, "P-VIEW-META", null);
    assertThatThrownBy(() -> service.list(current, null, null, 1, 50))
        .isInstanceOf(MlaaException.class);
    verify(scope).organization(current.organizationId());
    verifyNoInteractions(mapper);
  }

  @Test
  void 보이는_프로젝트만_목록과_전체_수에_같이_적용한다() {
    UUID hidden = UUID.fromString("00000000-0000-7000-8000-000000000002");
    when(mapper.projects()).thenReturn(List.of(id, hidden));
    when(permissions.allowed(current, "P-VIEW-CONTENT", id)).thenReturn(true);
    when(mapper.list("요구", null, List.of(id), 50, 0L)).thenReturn(List.of());
    when(mapper.count("요구", null, List.of(id))).thenReturn(7);
    var result = service.list(current, "요구", null, 1, 50);
    assertThat(result.total()).isEqualTo(7);
    verify(mapper).list("요구", null, List.of(id), 50, 0L);
    verify(mapper).count("요구", null, List.of(id));
  }

  @Test
  void 대상_프로젝트의_내용을_볼_수_없으면_거부한다() {
    when(mapper.recordProject(id)).thenReturn(id);
    assertThatThrownBy(() -> service.list(current, null, id, 1, 50))
        .isInstanceOf(MlaaException.class);
    verify(permissions).allowed(current, "P-VIEW-CONTENT", id);
  }

  @Test
  void 큰_쪽_번호도_오프셋이_넘치지_않고_쪽_크기는_상한을_지킨다() {
    when(mapper.projects()).thenReturn(List.of());
    long offset = (Integer.MAX_VALUE - 1L) * 100;
    when(mapper.list(null, null, List.of(), 100, offset)).thenReturn(List.of());
    var result = service.list(current, null, null, Integer.MAX_VALUE, 1000);
    assertThat(result.size()).isEqualTo(100);
    verify(mapper).list(null, null, List.of(), 100, offset);
  }
}
