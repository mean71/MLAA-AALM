package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Changed;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.changerequest.service.TraceLinkService;
import dev.mlaa.global.common.CurrentAccount;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 추적 링크 — 잇기 · 끊기, 기록의 추적 링크 목록 */
@RestController
@Validated
class TraceLinkController {

  private final TraceLinkService links;

  TraceLinkController(TraceLinkService links) {
    this.links = links;
  }

  /** 잇기 또는 끊기(계약: post_trace_links) */
  @PostMapping("/api/v1/trace-links")
  @ResponseStatus(HttpStatus.CREATED)
  Changed write(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody Write request) {
    return links.write(current, request);
  }

  /** 기록의 추적 링크 — 나가는 연결과 들어오는 연결(계약: get_records_record_id_trace_links) */
  @GetMapping("/api/v1/records/{recordId}/trace-links")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "include", required = false) @Nullable String include) {
    return links.list(current, recordId, "ended".equals(include));
  }
}
