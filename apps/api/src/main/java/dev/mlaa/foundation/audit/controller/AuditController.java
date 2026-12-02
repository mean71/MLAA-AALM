package dev.mlaa.foundation.audit.controller;

import dev.mlaa.foundation.audit.dto.AuditDtos.Page;
import dev.mlaa.foundation.audit.service.AuditQueryService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 감사 보기 */
@RestController
class AuditController {

  private final AuditQueryService audits;

  AuditController(AuditQueryService audits) {
    this.audits = audits;
  }

  /** 감사 기록 목록 — 대상 하나나 프로젝트 하나로 좁힐 수 있다(계약: get_audit_logs) */
  @GetMapping("/api/v1/audit-logs")
  Page list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "target_kind", required = false) @Nullable String targetKind,
      @RequestParam(name = "target_id", required = false) @Nullable UUID targetId,
      @RequestParam(name = "decision", required = false) @Nullable String decision,
      @RequestParam(name = "related_account_id", required = false) @Nullable UUID relatedAccountId,
      @RequestParam(name = "project_id", required = false) @Nullable UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "group", required = false) @Nullable String group,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return audits.list(
        current,
        targetKind,
        targetId,
        decision,
        relatedAccountId,
        projectId,
        search,
        filter,
        sort,
        group,
        page,
        size);
  }
}
