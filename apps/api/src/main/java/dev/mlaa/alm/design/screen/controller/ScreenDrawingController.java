package dev.mlaa.alm.design.screen.controller;

import dev.mlaa.alm.design.screen.dto.ScreenDrawingDtos.ScreenDrawingModel;
import dev.mlaa.alm.design.screen.service.ScreenDrawingService;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 화면 그림 자료 — 읽기만 */
@RestController
class ScreenDrawingController {

  private final ScreenDrawingService drawings;

  ScreenDrawingController(ScreenDrawingService drawings) {
    this.drawings = drawings;
  }

  /** 화면 설계서 하나의 화면 그림 자료(계약: get_records_record_id_drawing_model) */
  @GetMapping("/api/v1/records/{recordId}/drawing-model")
  ScreenDrawingModel drawingModel(
      @AuthenticationPrincipal CurrentAccount current, @PathVariable("recordId") UUID recordId) {
    return drawings.drawingModel(current, recordId);
  }
}
