package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.End;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Ended;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Linked;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.ReferrerPage;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.StalePage;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.changerequest.service.TraceLinkService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Set;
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

/** 추적 링크 — 잇기 · 끊기, 기록의 추적 링크 목록 · 낡은 링크 · 가리키는 기록 */
@RestController
@Validated
class TraceLinkController {

  private static final Set<Integer> SIZES = Set.of(25, 50, 100);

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

  /** 기록의 낡은 링크 — 상대가 그 뒤 새 판이 됐거나 보관된 나가는 링크(계약: get_records_record_id_stale_links) */
  @GetMapping("/api/v1/records/{recordId}/stale-links")
  StalePage staleLinks(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "from_id", required = false) @Nullable UUID fromId,
      @RequestParam(name = "ended_at", required = false) @Nullable String endedAt,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    unsupported("/from_id", fromId);
    unsupported("/ended_at", endedAt);
    return links.staleLinks(current, recordId, conditions(search, filter, sort, group, page, size));
  }

  /** 이 기록을 가리키는 지금 기록 — 들어오는 살아 있는 링크(계약: get_records_record_id_referrers) */
  @GetMapping("/api/v1/records/{recordId}/referrers")
  ReferrerPage referrers(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "to_id", required = false) @Nullable UUID toId,
      @RequestParam(name = "ended_at", required = false) @Nullable String endedAt,
      @RequestParam(name = "target_id", required = false) @Nullable UUID targetId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    unsupported("/to_id", toId);
    unsupported("/ended_at", endedAt);
    unsupported("/target_id", targetId);
    return links.referrers(current, recordId, conditions(search, filter, sort, group, page, size));
  }

  /** 쪽 크기는 계약의 값(25 · 50 · 100)만, 정렬은 기본 차례(종류 → 번호)만 받는다 */
  private static ListConditions conditions(
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    if (page < 1 || !SIZES.contains(size)) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "쪽 · 쪽 크기의 값이 맞지 않습니다");
    }
    return ListConditions.of(search, filter, sort, group, page, size, Set.of());
  }

  /** 아직 받지 않는 조건 — 조용히 무시하면 거른 것처럼 보이므로 거부한다 */
  private static void unsupported(String field, @Nullable Object value) {
    if (value != null) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, field, "아직 받지 않는 조건입니다");
    }
  }
}
