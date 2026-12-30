package dev.mlaa.alm.planning.requirement.service;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.foundation.records.api.RecordHead;
import dev.mlaa.foundation.records.domain.RecordRow;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 칸마다 다른 표식 값을 넣어, 옮겨 담을 때 칸이 뒤바뀌지 않음을 본다(형식이 같은 칸끼리 뒤바뀌면 모양 시험은 못 잡음) */
class RecordRowToHeadTests {

  private static final UUID ID = UUID.fromString("00000000-0000-7000-8000-000000000001");
  private static final UUID PROJECT = UUID.fromString("00000000-0000-7000-8000-000000000002");
  private static final UUID ACCOUNT = UUID.fromString("00000000-0000-7000-8000-000000000003");
  private static final UUID TRASHED_BY = UUID.fromString("00000000-0000-7000-8000-000000000004");
  private static final OffsetDateTime TRASHED_AT = OffsetDateTime.parse("2026-01-01T00:00:00Z");
  private static final OffsetDateTime AT = OffsetDateTime.parse("2026-02-02T00:00:00Z");

  @Test
  void 기록_줄을_머리_줄로_옮겨도_칸마다_값이_그대로다() {
    assertThat(
            RequirementQueryService.heads(
                List.of(
                    new RecordRow(
                        ID,
                        PROJECT,
                        "종류",
                        "번호",
                        TRASHED_AT,
                        1,
                        2,
                        3,
                        "제목",
                        "{\"값\":1}",
                        AT,
                        ACCOUNT,
                        "길",
                        true,
                        "설명",
                        "링크",
                        TRASHED_BY))))
        .containsExactly(
            new RecordHead(
                ID,
                PROJECT,
                "종류",
                "번호",
                TRASHED_AT,
                1,
                2,
                3,
                "제목",
                "{\"값\":1}",
                AT,
                ACCOUNT,
                "길",
                true,
                "설명",
                "링크",
                TRASHED_BY));
  }
}
