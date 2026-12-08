package dev.mlaa.alm.design.interfaces.controller;

import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.ErrorCodePage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.InterfaceDetail;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.InterfaceSummary;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.LinkPage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.OperationPage;
import dev.mlaa.alm.design.interfaces.dto.InterfaceDtos.QueryPage;
import dev.mlaa.alm.design.interfaces.service.InterfaceService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 인터페이스 설계 조회 — 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
class InterfaceController {

  private final InterfaceService interfaces;

  InterfaceController(InterfaceService interfaces) {
    this.interfaces = interfaces;
  }

  /** 현황(계약: get_projects_project_id_interfaces_summary) */
  @GetMapping("/api/v1/projects/{projectId}/interfaces/summary")
  InterfaceSummary summary(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("projectId") UUID projectId) {
    return interfaces.summary(current, projectId);
  }

  /** HTTP 경로 목록(계약: get_projects_project_id_interfaces) */
  @GetMapping("/api/v1/projects/{projectId}/interfaces")
  OperationPage operations(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "method", required = false) @Nullable String method,
      @RequestParam(name = "tag", required = false) @Nullable String tag,
      @RequestParam(name = "pair", required = false) @Nullable String pair,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return interfaces.operations(current, projectId, search, method, tag, pair, page, size);
  }

  /** 연산(조회 정의) 목록과 짝지은 경로(계약: get_projects_project_id_interfaces_queries) */
  @GetMapping("/api/v1/projects/{projectId}/interfaces/queries")
  QueryPage queries(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "pair", required = false) @Nullable String pair,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return interfaces.queries(current, projectId, search, pair, page, size);
  }

  /** 오류 코드 모아 보기(계약: get_projects_project_id_interfaces_error_codes) */
  @GetMapping("/api/v1/projects/{projectId}/interfaces/error-codes")
  ErrorCodePage errorCodes(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return interfaces.errorCodes(current, projectId, page, size);
  }

  /** 인터페이스 하나 — 본문과 짝(계약: get_records_record_id_interface) */
  @GetMapping("/api/v1/records/{recordId}/interface")
  InterfaceDetail detail(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return interfaces.detail(current, recordId);
  }

  /** 인터페이스 하나의 이어진 기록(계약: get_records_record_id_interface_links) */
  @GetMapping("/api/v1/records/{recordId}/interface/links")
  LinkPage links(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "side", defaultValue = "up") String side,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return interfaces.links(current, recordId, side, page, size);
  }
}
