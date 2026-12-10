package dev.mlaa.alm.planning.work.domain;

import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 작업 목록의 조건.
 *
 * @param like 찾기 글자(LIKE 꼴 — 없으면 null)
 * @param byParent 상위로 좁히는가
 * @param parentId 상위 작업(byParent인데 null이면 맨 위 작업만)
 * @param level 계층 단계
 * @param phase 물려받은 단계
 * @param status 보이는 상태
 * @param overdue 마감 지난 것만
 * @param assigneeId 담당 구성원
 * @param today 오늘(마감 지남의 기준)
 * @param sort 정렬 열(wbs_no · title · due · start_plan · updated_at · phase)
 * @param descending 내림인가
 */
public record WorkQuery(
    UUID projectId,
    @Nullable String like,
    boolean byParent,
    @Nullable UUID parentId,
    @Nullable String level,
    @Nullable String phase,
    @Nullable String status,
    boolean overdue,
    @Nullable UUID assigneeId,
    LocalDate today,
    String sort,
    boolean descending,
    int limit,
    long offset) {}
