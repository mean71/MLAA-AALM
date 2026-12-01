package dev.mlaa.foundation.changerequest.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.changerequest.domain.SameRequestLink;
import dev.mlaa.foundation.changerequest.mapper.ChangeRequestMapper;
import dev.mlaa.foundation.changerequest.mapper.ImpactPreviewMapper;
import dev.mlaa.foundation.changerequest.mapper.TraceLinkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.port.AuthorizationPort;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 다시 잇기 — 칸 참조는 출발의 새 판, 사람이 이은 링크는 출발 판 그대로, 상대 판은 늘 상대의 새 판. */
class ImpactPreviewServiceTests {

  private static final UUID ORG = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID A = UUID.fromString("00000000-0000-7000-8000-00000000000a");
  private static final UUID B = UUID.fromString("00000000-0000-7000-8000-00000000000b");
  private static final UUID FIELD = UUID.fromString("00000000-0000-7000-8000-0000000000f1");
  private static final UUID MANUAL = UUID.fromString("00000000-0000-7000-8000-0000000000f2");

  private final ImpactPreviewMapper mapper = mock(ImpactPreviewMapper.class);
  private final TraceLinkMapper links = mock(TraceLinkMapper.class);
  private final ImpactPreviewService service =
      new ImpactPreviewService(
          mapper,
          mock(ChangeRequestMapper.class),
          links,
          mock(RecordAccess.class),
          mock(AssignmentReader.class),
          mock(AuthorizationPort.class),
          mock(AuditLog.class),
          mock(DbScope.class),
          Clock.systemUTC());

  @Test
  void 칸_참조는_출발의_새_판으로_사람_링크는_출발_판_그대로_다시_잇는다() {
    when(mapper.sameRequestLinks(eq(ORG), anyCollection()))
        .thenReturn(
            List.of(
                new SameRequestLink(FIELD, A, B, "req.group", 3),
                new SameRequestLink(MANUAL, B, A, null, null)));
    when(links.endForRelink(any())).thenReturn(1);

    assertThat(service.relink(ORG, Map.of(A, 4, B, 7))).isEqualTo(2);

    verify(links).insertRelinked(any(), eq(FIELD), eq(7), eq(4));
    verify(links).insertRelinked(any(), eq(MANUAL), eq(4), eq((Integer) null));
  }

  @Test
  void 대상이_하나면_다시_이을_것이_없다() {
    assertThat(service.relink(ORG, Map.of(A, 2))).isZero();
    verify(mapper, never()).sameRequestLinks(any(), anyCollection());
  }
}
