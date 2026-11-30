package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.End;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Ended;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Linked;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.changerequest.service.TraceLinkService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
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

  /** 잇기 — 링크 ID는 서버가 만든다(계약: post_trace_links) */
  @PostMapping("/api/v1/trace-links")
  @ResponseStatus(HttpStatus.CREATED)
  Linked link(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody Write request) {
    return links.link(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_trace_links", 201, request));
  }

  /** 끊기 — 지우지 않고 끊은 때를 적는다(계약: post_trace_links_trace_link_id_end) */
  @PostMapping("/api/v1/trace-links/{traceLinkId}/end")
  Ended end(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("traceLinkId") UUID traceLinkId,
      @Valid @RequestBody End request) {
    return links.end(
        current,
        traceLinkId,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "post_trace_links_trace_link_id_end", 200, traceLinkId, request));
  }

  /** 기록의 추적 링크 — 나가는 연결(기본) 또는 들어오는 연결(계약: get_records_record_id_trace_links) */
  @GetMapping("/api/v1/records/{recordId}/trace-links")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "direction", defaultValue = "out") String direction,
      @RequestParam(name = "include", required = false) @Nullable String include) {
    if (!direction.equals("out") && !direction.equals("in")) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/direction", "out 또는 in이어야 합니다");
    }
    return links.list(current, recordId, direction.equals("in"), "ended".equals(include));
  }
}
