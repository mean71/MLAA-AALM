package dev.mlaa.admin.operator.controller;

import dev.mlaa.admin.operator.dto.LegalDocumentDtos.LegalDocumentPublish;
import dev.mlaa.admin.operator.dto.LegalDocumentDtos.LegalDocumentPublished;
import dev.mlaa.admin.operator.service.LegalDocumentPublishService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 서비스 관리 — 고지 문서 새 버전 게시(다른 계정 종류에는 없는 주소와 같은 답) */
@RestController
@Validated
class OpsLegalDocumentController {

  private final LegalDocumentPublishService documents;

  OpsLegalDocumentController(LegalDocumentPublishService documents) {
    this.documents = documents;
  }

  /** 새 버전 게시(계약: post_ops_legal_documents) */
  @PostMapping("/api/v1/ops/legal-documents")
  @ResponseStatus(HttpStatus.CREATED)
  LegalDocumentPublished publish(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody LegalDocumentPublish request) {
    return documents.publish(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "post_ops_legal_documents", 201, request));
  }
}
