package dev.mlaa.admin.operator.controller;

import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationCreate;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationCreated;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationPage;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationRevoke;
import dev.mlaa.admin.operator.dto.SignupInvitationDtos.InvitationRevoked;
import dev.mlaa.admin.operator.service.SignupInvitationService;
import dev.mlaa.global.common.CurrentAccount;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 서비스 관리 — 가입 초대(다른 계정 종류에는 없는 주소와 같은 답) */
@RestController
@Validated
class SignupInvitationController {

  private final SignupInvitationService invitations;

  SignupInvitationController(SignupInvitationService invitations) {
    this.invitations = invitations;
  }

  /** 초대 목록 한 쪽(계약: get_ops_invitations) */
  @GetMapping("/api/v1/ops/invitations")
  InvitationPage list(
      @AuthenticationPrincipal CurrentAccount current,
      @RequestParam(name = "filter", required = false) @Nullable List<String> filter,
      @RequestParam(name = "page", defaultValue = "1") int page,
      @RequestParam(name = "size", defaultValue = "50") int size) {
    return invitations.list(current, filter, page, size);
  }

  /** 초대 만들기 — 코드와 링크의 원문은 이 응답에만(계약: post_ops_invitations) */
  @PostMapping("/api/v1/ops/invitations")
  @ResponseStatus(HttpStatus.CREATED)
  InvitationCreated create(
      @AuthenticationPrincipal CurrentAccount current,
      @Valid @RequestBody InvitationCreate request) {
    return invitations.create(current, request);
  }

  /** 초대 회수(계약: post_ops_invitations_invitation_id_revoke) */
  @PostMapping("/api/v1/ops/invitations/{invitation_id}/revoke")
  InvitationRevoked revoke(
      @AuthenticationPrincipal CurrentAccount current,
      @PathVariable("invitation_id") UUID invitationId,
      @Valid @RequestBody InvitationRevoke request) {
    return invitations.revoke(current, invitationId, request);
  }
}
