package dev.mlaa.reporting.docs.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 요구사항 정의서의 한 줄 — 요구 하나의 지금 버전과 그 요구에 딸린 셈.
 *
 * @param id 요구
 * @param no 요구 번호
 * @param version 지금 버전
 * @param approved 그 버전이 승인본인가
 * @param title 제목
 * @param requirementClass 분류
 * @param status 저장된 요구 상태(후보 · 보류 · 폐기 — 승인은 저장하지 않고 {@link #display()}가 계산한다)
 * @param areaId 기능 영역(요구사항 문서)
 * @param at 마지막 갱신
 * @param criteria 수용 기준 수
 * @param moscow 수용 기준 줄들의 중요도(겹치지 않게)
 * @param release 수용 기준 줄들의 우선순위(겹치지 않게)
 * @param openChangeRequests 열린 변경 요청 수
 * @param staleLinks 재확인 대상 수(상대가 그 뒤에 새 버전이 된 연결)
 * @param domain 적용 분야(고른 것을 「 · 」로 이음 — 고르지 않았으면 빔)
 */
public record RequirementLine(
    UUID id,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    @Nullable String requirementClass,
    @Nullable String status,
    @Nullable UUID areaId,
    OffsetDateTime at,
    int criteria,
    @Nullable String moscow,
    @Nullable String release,
    int openChangeRequests,
    int staleLinks,
    @Nullable String domain) {

  /** 보이는 요구 상태 — 요구 목록 · 상세와 같은 식: 보류 · 폐기는 고른 값 그대로, 지금 버전이 승인본이면 승인, 그 밖은 후보 */
  public String display() {
    if ("폐기".equals(status) || "보류".equals(status)) {
      return status;
    }
    return approved ? "승인" : "후보";
  }
}
