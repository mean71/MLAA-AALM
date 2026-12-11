package dev.mlaa.alm.planning.work.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 작업(WBS 요소) 한 줄 — 지금 버전의 값과 계산 값.
 *
 * @param fieldValues 값 묶음(JSON 글)
 * @param approvedVersion 승인본 버전(없으면 null)
 * @param accountId 지금 버전을 저장한 계정
 * @param wbsNo WBS 번호(계층 번호 — 계산)
 * @param phase 물려받은 단계(계산 — 맨 위 작업의 값)
 * @param status 보이는 작업 상태(계산)
 * @param recheck 열린 재확인 대상이 있는가
 * @param actualStart 가져온 실제 시작이 있으면 그날, 없으면 고른 상태가 처음 진행 중이 된 때
 * @param actualEnd 지금 완료일 때만 — 가져온 실제 끝이 있고 완료에서 벗어난 적이 없으면 그날, 아니면 완료가 된 때
 * @param overdue 마감이 지났는데 완료가 아닌가
 */
public record WorkItemRow(
    UUID id,
    String no,
    int version,
    @Nullable String title,
    String fieldValues,
    @Nullable Integer approvedVersion,
    OffsetDateTime at,
    UUID accountId,
    String wbsNo,
    @Nullable String phase,
    String status,
    boolean recheck,
    @Nullable OffsetDateTime actualStart,
    @Nullable OffsetDateTime actualEnd,
    boolean overdue,
    int childrenDone,
    int childrenLeft) {}
