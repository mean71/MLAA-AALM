package dev.mlaa.reporting.docs.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.reporting.docs.domain.ExportKindCount;
import dev.mlaa.reporting.docs.mapper.DocumentMapper;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 프로젝트 전체 내보내기 — 종류마다 읽기 행위를 판정해 못 읽는 종류는 읽지 않고 「빠진 종류」로 적는다. */
class ProjectExportAccessTests {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Test
  void 읽을_권한이_없는_종류는_빠지고_파일에_빠진_종류로_적힌다() throws Exception {
    DocumentMapper mapper = mock(DocumentMapper.class);
    RecordReads records = mock(RecordReads.class);
    AuthorizationPort permissions = mock(AuthorizationPort.class);
    UUID project = UUID.randomUUID();
    CurrentAccount current = mock(CurrentAccount.class);
    when(current.organizationId()).thenReturn(UUID.randomUUID());
    when(current.principalKind()).thenReturn(dev.mlaa.global.common.PrincipalKind.HUMAN_SESSION);
    when(mapper.projectName(project)).thenReturn("권한 시험");
    when(mapper.exportKindCounts(project))
        .thenReturn(List.of(new ExportKindCount("결정", 0, 0), new ExportKindCount("요구", 0, 0)));
    when(permissions.allowed(any(), eq("P-VIEW-CONTENT"), eq(project))).thenReturn(true);
    when(permissions.allowed(any(), eq("P-DECISION-READ"), eq(project))).thenReturn(false);
    when(records.list(
            any(),
            eq(project),
            any(),
            anyBoolean(),
            anyBoolean(),
            any(),
            any(),
            any(),
            any(),
            any(),
            anyInt(),
            anyInt()))
        .thenReturn(new RecordPage(List.of(), 0, 1, 100));
    ProjectExportService service =
        new ProjectExportService(
            mapper,
            records,
            permissions,
            mock(DbScope.class),
            mock(dev.mlaa.foundation.audit.api.AuditLog.class),
            Clock.fixed(Instant.parse("2026-12-09T00:00:00Z"), ZoneOffset.UTC),
            JSON,
            Map.of("결정", "P-DECISION-READ"),
            100);
    ByteArrayOutputStream out = new ByteArrayOutputStream();

    service.export(current, project, () -> out);

    JsonNode file = JSON.readTree(out.toString(java.nio.charset.StandardCharsets.UTF_8));
    assertThat(file.path("missing_kinds").size()).isEqualTo(1);
    assertThat(file.path("missing_kinds").get(0).path("kind").asString()).isEqualTo("결정");
    assertThat(file.path("summary").has("결정")).isFalse();
    assertThat(file.path("summary").has("요구")).isTrue();
    for (JsonNode section : file.path("sections")) {
      assertThat(section.path("id").asString()).isNotEqualTo("record:결정");
    }
    verify(records, never())
        .list(
            any(),
            any(),
            eq("결정"),
            anyBoolean(),
            anyBoolean(),
            any(),
            any(),
            any(),
            any(),
            any(),
            anyInt(),
            anyInt());
  }
}
