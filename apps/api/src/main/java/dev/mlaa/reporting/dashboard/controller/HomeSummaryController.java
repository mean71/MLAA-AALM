package dev.mlaa.reporting.dashboard.controller;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.reporting.dashboard.dto.HomeSummaryDtos.HomeSummary;
import dev.mlaa.reporting.dashboard.service.HomeSummaryService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 홈 요약 */
@RestController
class HomeSummaryController {

  private final HomeSummaryService summaries;

  HomeSummaryController(HomeSummaryService summaries) {
    this.summaries = summaries;
  }

  /** 볼 수 있는 프로젝트의 요약과 내가 처리할 일(계약: get_me_home_summary) */
  @GetMapping("/api/v1/me/home-summary")
  HomeSummary summary(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return summaries.summary(current, page, size);
  }
}
