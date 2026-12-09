package dev.mlaa.reporting.docs.controller;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.reporting.docs.api.ProjectExports;
import dev.mlaa.reporting.docs.dto.DocumentDtos.DocumentView;
import dev.mlaa.reporting.docs.service.DocumentService;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 문서 보기 */
@RestController
class DocumentController {

  private final DocumentService documents;
  private final ProjectExports exports;

  DocumentController(DocumentService documents, ProjectExports exports) {
    this.documents = documents;
    this.exports = exports;
  }

  /** 양식 하나를 지금 기록으로 그린다 — 절과 커서를 주면 그 절의 다음 쪽(계약: get_projects_project_id_documents_form) */
  @GetMapping("/api/v1/projects/{projectId}/documents/{form}")
  DocumentView view(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @PathVariable("form") String form,
      @RequestParam(name = "section", required = false) @Nullable String section,
      @RequestParam(name = "cursor", required = false) @Nullable String cursor) {
    return documents.view(current, projectId, form, section, cursor);
  }

  /**
   * 프로젝트 전체 내보내기 — 읽을 수 있는 자료를 JSON 한 파일로(계약: get_projects_project_id_export). 거절은 첫 바이트 전에 문제 응답으로
   * 나가고, 통과하면 쪽 단위로 읽어 흘려보낸다.
   */
  @GetMapping("/api/v1/projects/{projectId}/export")
  void export(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      HttpServletResponse response) {
    exports.export(
        current,
        projectId,
        () -> {
          response.setContentType("application/json;charset=UTF-8");
          response.setHeader("Content-Disposition", "attachment; filename=\"project-export.json\"");
          response.setHeader("Cache-Control", "no-store");
          try {
            OutputStream out = response.getOutputStream();
            return out;
          } catch (IOException e) {
            throw new UncheckedIOException(e);
          }
        });
  }
}
