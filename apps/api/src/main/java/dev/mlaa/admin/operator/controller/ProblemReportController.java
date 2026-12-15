package dev.mlaa.admin.operator.controller;

import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportPage;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportSubmit;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.ReportSubmitted;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.StatusChange;
import dev.mlaa.admin.operator.dto.ProblemReportDtos.StatusChanged;
import dev.mlaa.admin.operator.service.ProblemReportService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 제품 안 문제 보고 — 보내기(로그인한 사람)와 서비스 관리의 접수 목록 · 처리 상태(다른 계정 종류에는 없는 주소와 같은 답) */
@RestController
@Validated
class ProblemReportController {

  private final ProblemReportService reports;

  ProblemReportController(ProblemReportService reports) {
    this.reports = reports;
  }

  /** 문제 보고 보내기 — 하루 한도를 넘으면 429와 다시 보낼 수 있을 때까지 남은 초(계약: post_reports) */
  @PostMapping("/api/v1/reports")
  @ResponseStatus(HttpStatus.CREATED)
  ReportSubmitted submit(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestHeader(name = HttpHeaders.USER_AGENT, required = false) @Nullable String userAgent,
      @Valid @RequestBody ReportSubmit request,
      HttpServletResponse response) {
    try {
      return reports.submit(current, request, userAgent);
    } catch (MlaaException e) {
      if (e.errorCode() == ErrorCode.RATE_LIMITED) {
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(reports.retryAfterSeconds()));
      }
      throw e;
    }
  }

  /** 접수 목록 한 쪽과 처리 상태마다 건수(계약: get_ops_reports) */
  @GetMapping("/api/v1/ops/reports")
  ReportPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return reports.list(current, filter, page, size);
  }

  /** 처리 상태 바꾸기 — 여러 건을 한 번에(계약: post_ops_reports_status) */
  @PostMapping("/api/v1/ops/reports/status")
  StatusChanged changeStatus(
      @AuthenticationPrincipal CurrentAccount current, @Valid @RequestBody StatusChange request) {
    return reports.changeStatus(current, request);
  }
}
