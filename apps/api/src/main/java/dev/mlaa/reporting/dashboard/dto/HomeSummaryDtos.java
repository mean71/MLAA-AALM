package dev.mlaa.reporting.dashboard.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 홈 요약 응답의 형 */
public final class HomeSummaryDtos {

  private HomeSummaryDtos() {}

  /**
   * 열린 일 한 종류의 수.
   *
   * @param total 열린 전체 수
   * @param mine 그 가운데 내가 처리할 수 있는 수
   */
  public record OpenCount(int total, int mine) {}

  /**
   * 프로젝트 한 줄 — 볼 수 있는 프로젝트만 온다.
   *
   * @param projectId 프로젝트
   * @param name 이름
   * @param archived 보관했는가
   * @param workCounts 작업 상태별 수(모든 상태가 들어 있다 — 없으면 0)
   * @param open 열린 일 종류별 수(변경 요청 · 재확인 대상 · 결정 제안)
   */
  public record ProjectSummary(
      @JsonProperty("project_id") UUID projectId,
      String name,
      boolean archived,
      @JsonProperty("work_counts") Map<String, Integer> workCounts,
      Map<String, OpenCount> open) {}

  /**
   * 내가 처리할 일 한 줄.
   *
   * @param kind 종류
   * @param projectId 프로젝트
   * @param projectName 프로젝트 이름
   * @param refId 그 일의 ID
   * @param title 제목
   * @param at 생긴 때
   */
  public record PendingItem(
      String kind,
      @JsonProperty("project_id") UUID projectId,
      @JsonProperty("project_name") String projectName,
      @JsonProperty("ref_id") UUID refId,
      String title,
      OffsetDateTime at) {}

  /**
   * 내가 처리할 일.
   *
   * @param total 내가 처리할 수 있는 전체 수
   * @param ages 묵은 기간별 수(생긴 때부터 — 모든 칸이 들어 있다)
   * @param items 오래된 것부터 앞쪽 몇 건
   */
  public record Pending(int total, Map<String, Integer> ages, List<PendingItem> items) {}

  /**
   * 볼 수 있는 프로젝트 전체의 합.
   *
   * @param workCounts 작업 상태별 수
   * @param open 열린 일 종류별 수
   */
  public record Totals(
      @JsonProperty("work_counts") Map<String, Integer> workCounts, Map<String, OpenCount> open) {}

  /**
   * 홈 요약.
   *
   * @param items 프로젝트의 한 쪽(이름 순)
   * @param total 볼 수 있는 프로젝트 수
   * @param page 쪽
   * @param size 쪽 크기
   * @param totals 볼 수 있는 프로젝트 전체의 합
   * @param pending 내가 처리할 일
   */
  public record HomeSummary(
      List<ProjectSummary> items, int total, int page, int size, Totals totals, Pending pending) {}
}
