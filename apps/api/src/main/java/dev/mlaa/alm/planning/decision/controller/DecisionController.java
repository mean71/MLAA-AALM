package dev.mlaa.alm.planning.decision.controller;

import dev.mlaa.alm.planning.decision.dto.DecisionDtos.DecisionPage;
import dev.mlaa.alm.planning.decision.service.DecisionService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 의사결정 기록 목록 — 쓰기는 기록 연산을 그대로 쓴다 */
@RestController
class DecisionController {

  private final DecisionService decisions;

  DecisionController(DecisionService decisions) {
    this.decisions = decisions;
  }

  /** 결정 목록(계약: get_projects_project_id_decisions) */
  @GetMapping("/api/v1/projects/{projectId}/decisions")
  DecisionPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("projectId") UUID projectId,
      @RequestParam(name = "q", required = false) @Nullable String search,
      @RequestParam MultiValueMap<String, String> parameters,
      @RequestParam(name = "sort", required = false) @Nullable String sort,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    // 열 규칙의 값에는 쉼표가 든다(in) — 쉼표로 쪼개지지 않게 보낸 값 그대로 읽는다
    List<String> filter = parameters.get("filter");
    return decisions.list(current, projectId, search, filter, sort, page, size);
  }
}
