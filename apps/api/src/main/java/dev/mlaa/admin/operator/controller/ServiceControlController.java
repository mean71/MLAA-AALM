package dev.mlaa.admin.operator.controller;

import dev.mlaa.admin.operator.dto.ServiceControlDtos.Changed;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ChangedAll;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ServiceControlUpdate;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ServiceControls;
import dev.mlaa.admin.operator.dto.ServiceControlDtos.ServiceControlsUpdate;
import dev.mlaa.admin.operator.service.ServiceControlService;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/** 서비스 관리 — 가입 문 · 하루 가입 상한 · 인증번호 하루 상한(다른 계정 종류에는 없는 주소와 같은 답) */
@RestController
@Validated
class ServiceControlController {

  private final ServiceControlService controls;

  ServiceControlController(ServiceControlService controls) {
    this.controls = controls;
  }

  /** 가입 문 화면 한 장(계약: get_ops_service_controls) */
  @GetMapping("/api/v1/ops/service-controls")
  ServiceControls read(@AuthenticationPrincipal CurrentAccount current) {
    return controls.read(current);
  }

  /** 운영 제어 여럿을 한 처리로 바꾸기 — 전부 바뀌거나 전부 안 바뀐다(계약: put_ops_service_controls) */
  @PutMapping("/api/v1/ops/service-controls")
  ChangedAll changeAll(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody ServiceControlsUpdate request) {
    return controls.changeAll(
        current,
        request,
        RequestLedgerPort.Key.of(idempotencyKey, "put_ops_service_controls", 200, request));
  }

  /** 운영 제어 하나 바꾸기(계약: put_ops_service_controls_control) */
  @PutMapping("/api/v1/ops/service-controls/{control}")
  Changed change(
      @RequestHeader("Idempotency-Key") @NotBlank String idempotencyKey,
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("control") String control,
      @Valid @RequestBody ServiceControlUpdate request) {
    return controls.change(
        current,
        control,
        request,
        RequestLedgerPort.Key.of(
            idempotencyKey, "put_ops_service_controls_control", 200, control, request));
  }
}
