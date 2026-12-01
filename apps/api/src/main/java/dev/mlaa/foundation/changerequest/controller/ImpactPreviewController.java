package dev.mlaa.foundation.changerequest.controller;

import dev.mlaa.foundation.changerequest.dto.ImpactPreviewDtos.Preview;
import dev.mlaa.foundation.changerequest.service.ImpactPreviewService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 승인 전 영향 미리보기 — 변경 요청을 반영하면 생길 재확인 대상과 그 뒤 다시 볼 후보 수 */
@RestController
class ImpactPreviewController {

  private final ImpactPreviewService previews;

  ImpactPreviewController(ImpactPreviewService previews) {
    this.previews = previews;
  }

  /** 승인 전 영향 미리보기(계약: get_change_requests_change_request_id_impact_preview) */
  @GetMapping("/api/v1/change-requests/{changeRequestId}/impact-preview")
  Preview preview(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("changeRequestId") UUID changeRequestId,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return previews.preview(current, changeRequestId, page, size);
  }
}
