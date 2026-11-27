package dev.mlaa.reporting.docs.controller;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import dev.mlaa.reporting.docs.service.DocumentService;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 문서 보기 */
@RestController
class DocumentController {

  private final DocumentService documents;

  DocumentController(DocumentService documents) {
    this.documents = documents;
  }

  /** 양식 하나를 지금 기록으로 그린다(계약: get_projects_project_id_documents_form) */
  @GetMapping("/api/v1/projects/{projectId}/documents/{form}")
  DocumentView view(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @PathVariable("form") String form) {
    return documents.view(current, projectId, form);
  }
}
