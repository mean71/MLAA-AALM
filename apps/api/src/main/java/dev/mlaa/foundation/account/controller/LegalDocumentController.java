package dev.mlaa.foundation.account.controller;

import dev.mlaa.foundation.account.dto.LegalDocumentResponse;
import dev.mlaa.foundation.account.service.LegalDocumentService;
import org.jspecify.annotations.Nullable;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 고지 문서 — 로그인 없이 읽는다 */
@RestController
class LegalDocumentController {

  private final LegalDocumentService documents;

  LegalDocumentController(LegalDocumentService documents) {
    this.documents = documents;
  }

  /** 고지 문서 한 버전과 이력(계약: get_public_legal_documents) */
  @GetMapping("/api/v1/public/legal-documents")
  LegalDocumentResponse read(
      @RequestParam("kind") String kind,
      @RequestParam(name = "version", required = false) @Nullable Integer version) {
    return documents.read(kind, version);
  }
}
