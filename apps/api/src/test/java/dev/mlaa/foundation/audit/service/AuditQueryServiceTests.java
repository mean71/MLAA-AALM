package dev.mlaa.foundation.audit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.mapper.AuditLogMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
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
    assertThatThrownBy(() -> service.list(current, null, null, null, null, null, null, null, 1, 50))
        .isInstanceOf(MlaaException.class);
    verify(scope).organization(current.organizationId());
    verifyNoInteractions(mapper);
  }

  @Test
  void 보이는_프로젝트만_목록과_전체_수에_같이_적용한다() {
    UUID hidden = UUID.fromString("00000000-0000-7000-8000-000000000002");
    when(mapper.projects()).thenReturn(List.of(id, hidden));
    when(permissions.allowed(current, "P-VIEW-CONTENT", id)).thenReturn(true);
    ListConditions first = new ListConditions(null, List.of(), 1, 50);
    when(mapper.list("요구", null, null, null, null, List.of(id), first)).thenReturn(List.of());
    when(mapper.count("요구", null, null, null, null, List.of(id), first)).thenReturn(7);
    var result = service.list(current, "요구", null, null, null, null, null, null, 1, 50);
    assertThat(result.total()).isEqualTo(7);
    verify(mapper).list("요구", null, null, null, null, List.of(id), first);
    verify(mapper).count("요구", null, null, null, null, List.of(id), first);
  }

  @Test
  void 대상_프로젝트의_내용을_볼_수_없으면_거부한다() {
    when(mapper.recordProject(id)).thenReturn(id);
    assertThatThrownBy(() -> service.list(current, null, id, null, null, null, null, null, 1, 50))
        .isInstanceOf(MlaaException.class);
    verify(permissions).allowed(current, "P-VIEW-CONTENT", id);
  }

  @Test
  void 프로젝트로_좁히면_그_프로젝트_범위의_감사_보기와_내용_보기로_판정한다() {
    UUID project = UUID.fromString("00000000-0000-7000-8000-000000000003");
    when(mapper.recordProject(project)).thenReturn(project);
    when(mapper.projects()).thenReturn(List.of(project));
    when(permissions.allowed(current, "P-VIEW-CONTENT", project)).thenReturn(true);
    ListConditions first = new ListConditions(null, List.of(), 1, 50);
    when(mapper.count(null, null, null, null, project, List.of(project), first)).thenReturn(3);
    var result =
        service.list(current, null, null, null, null, project, null, null, null, null, 1, 50);
    assertThat(result.total()).isEqualTo(3);
    verify(permissions).require(current, "P-VIEW-META", project);
    verify(mapper).list(null, null, null, null, project, List.of(project), first);
  }

  @Test
  void 프로젝트와_대상을_함께_주거나_없는_프로젝트면_거부한다() {
    UUID project = UUID.fromString("00000000-0000-7000-8000-000000000003");
    assertThatThrownBy(() ->
            service.list(current, null, id, null, null, project, null, null, null, null, 1, 50))
        .isInstanceOf(MlaaException.class)
        .extracting(e -> ((MlaaException) e).errorCode())
        .isEqualTo(ErrorCode.VALUE_CHECK_FAILED);
    assertThatThrownBy(() ->
            service.list(current, null, null, null, null, project, null, null, null, null, 1, 50))
        .isInstanceOf(MlaaException.class)
        .extracting(e -> ((MlaaException) e).errorCode())
        .isEqualTo(ErrorCode.NOT_VISIBLE);
    verify(mapper, never()).list(any(), any(), any(), any(), any(), any(), any());
  }

  @Test
  void 큰_쪽_번호도_오프셋이_넘치지_않고_쪽_크기는_상한을_지킨다() {
    when(mapper.projects()).thenReturn(List.of());
    long offset = (Integer.MAX_VALUE - 1L) * 100;
    ListConditions last = new ListConditions(null, List.of(), Integer.MAX_VALUE, 100);
    when(mapper.list(null, null, null, null, null, List.of(), last)).thenReturn(List.of());
    var result =
        service.list(current, null, null, null, null, null, null, null, Integer.MAX_VALUE, 1000);
    assertThat(result.size()).isEqualTo(100);
    assertThat(last.offset()).isEqualTo(offset);
    verify(mapper).list(null, null, null, null, null, List.of(), last);
  }

  @Test
  void 열_규칙_거르기와_묶기는_받지_않고_정렬은_허용한_열만_받는다() {
    assertThatThrownBy(() ->
            service.list(
                current, null, null, null, null, List.of("decision:eq:허용"), null, null, 1, 50))
        .isInstanceOf(MlaaException.class)
        .extracting(e -> ((MlaaException) e).errorCode())
        .isEqualTo(ErrorCode.VALUE_CHECK_FAILED);
    assertThatThrownBy(
            () -> service.list(current, null, null, null, null, null, null, "origin", 1, 50))
        .isInstanceOf(MlaaException.class);
    assertThatThrownBy(
            () -> service.list(current, null, null, null, null, null, "basis", null, 1, 50))
        .isInstanceOf(MlaaException.class);
    when(mapper.projects()).thenReturn(List.of());
    service.list(current, null, null, null, " 허용 ", null, "-decision,at", null, 1, 25);
    verify(mapper)
        .list(
            null,
            null,
            null,
            null,
            null,
            List.of(),
            new ListConditions(
                "허용",
                List.of(
                    new ListConditions.Order("decision", true),
                    new ListConditions.Order("at", false)),
                1,
                25));
  }
}
