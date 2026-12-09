package dev.mlaa.alm.design.data.controller;

import dev.mlaa.alm.design.data.dto.DataDesignDtos.DesignPage;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.Erd;
import dev.mlaa.alm.design.data.dto.DataDesignDtos.TableDetail;
import dev.mlaa.alm.design.data.service.DataDesignService;
import dev.mlaa.alm.design.data.service.DataDesignService.RuleFilter;
import dev.mlaa.alm.design.data.service.DataDesignService.TableFilter;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 데이터 설계 조회 — 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
class DataDesignController {

  private final DataDesignService design;

  DataDesignController(DataDesignService design) {
    this.design = design;
  }

  /** 테이블 정의서 — 테이블 목록(계약: get_projects_project_id_data_design_tables) */
  @GetMapping("/api/v1/projects/{projectId}/data-design/tables")
  DesignPage tables(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "view", required = false) @Nullable String view,
      @RequestParam(name = "subject", required = false) @Nullable String subject,
      @RequestParam(name = "store_id", required = false) @Nullable String store,
      @RequestParam(name = "state", required = false) @Nullable String state,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    // 폐기 포함(include_discarded)은 읽지 않는다 — 이 종류들은 범위에서 빼는 상태 칸이 없어 폐기된 기록이 생기지 않는다
    return design.tables(
        current, projectId, new TableFilter(view, subject, store, state, search, sort, page, size));
  }

  /** 테이블 하나의 본문(계약: get_records_record_id_table_detail) */
  @GetMapping("/api/v1/records/{recordId}/table-detail")
  TableDetail tableDetail(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("recordId") UUID recordId,
      @RequestParam(name = "view", required = false) @Nullable String view) {
    return design.tableDetail(current, recordId, view);
  }

  /** ERD(계약: get_projects_project_id_data_design_erd) */
  @GetMapping("/api/v1/projects/{projectId}/data-design/erd")
  Erd erd(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "subject", required = false) @Nullable String subject,
      @RequestParam(name = "columns", required = false) @Nullable String columns,
      @RequestParam(name = "view", required = false) @Nullable String view) {
    return design.erd(current, projectId, subject, columns, view);
  }

  /** 무결성 규칙(계약: get_projects_project_id_data_design_integrity_rules) */
  @GetMapping("/api/v1/projects/{projectId}/data-design/integrity-rules")
  DesignPage integrityRules(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "kind", required = false) @Nullable String kind,
      @RequestParam(name = "where", required = false) @Nullable String where,
      @RequestParam(name = "only", required = false) @Nullable String only,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return design.rules(
        current, projectId, new RuleFilter(kind, where, only, search, sort, page, size));
  }
}
