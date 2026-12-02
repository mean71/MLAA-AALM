package dev.mlaa.admin.operator.controller;

import dev.mlaa.admin.operator.config.ServiceNoticeProperties;
import dev.mlaa.admin.operator.dto.ServiceNoticeResponse;
import org.jspecify.annotations.Nullable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 운영 고지 값 — 로그인 없이 읽는다(운영 주체 · 문의 주소 · 제공 범위 · 운영 기간) */
@RestController
class ServiceNoticeController {

  private final ServiceNoticeProperties notice;

  ServiceNoticeController(ServiceNoticeProperties notice) {
    this.notice = notice;
  }

  /** 계약: get_public_service_notice */
  @GetMapping("/api/v1/public/service-notice")
  ServiceNoticeResponse read() {
    return new ServiceNoticeResponse(
        blankToNull(notice.operator()),
        blankToNull(notice.contactEmail()),
        blankToNull(notice.scope()),
        blankToNull(notice.period()));
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
