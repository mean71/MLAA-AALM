package dev.mlaa.foundation.approval.service;

import dev.mlaa.foundation.approval.domain.ApprovalTarget;
import dev.mlaa.foundation.approval.domain.ChallengeRow;
import dev.mlaa.foundation.approval.domain.ChangeRequestTarget;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalCreate;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalItem;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ApprovalPage;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Approved;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.Challenge;
import dev.mlaa.foundation.approval.dto.ApprovalDtos.ChallengeCreate;
import dev.mlaa.foundation.approval.mapper.ApprovalMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PasskeyPort;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ImpactPreviewPort;
import dev.mlaa.global.port.ProjectStatePort;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 사람 승인 — 승인 화면을 열 때 도전값을 대상 버전과 묶어 두고, 그 도전값에 대한 패스키 서명이 올 때만 승인으로 기록한다.
 *
 * <p>승인은 승인 행위를 가진 계정이 한다(소유자 계정은 조직의 루트라 직접 승인할 수 있다). 도전값은 한 번만 쓰이고, 요청한 계정만 쓸 수 있으며, 화면을 연 뒤 기록이
 * 바뀌었으면(버전이 올랐으면) 승인되지 않는다. 승인은 그 버전에만 붙는다 — 승인 뒤의 바꿈은 변경 요청으로만.
 */
@Service
public class ApprovalService {

  static final String ACTION = "P-BASELINE-CHANGE";

  /** 감사 보기 — 승인 기록을 읽는 다른 길 */
  private static final String VIEW_META = "P-VIEW-META";

  private static final Duration CHALLENGE_LIFETIME = Duration.ofMinutes(5);
  private static final Set<String> RECORD_KINDS = Set.of("요구", "기록(종류 무관)");
  private static final String CHANGE_REQUEST = "변경 요청";

  /** 변경 요청 승인의 입력 — 영향 지문(반영이 같은 열쇠로 다시 계산해 대조한다) */
  public static final String IMPACT_INPUT = "impact_fingerprint";

  private static final String IMPACT_FIELD = "/" + IMPACT_INPUT;

  /** 승인 목록에서 정렬할 수 있는 열 */
  private static final Set<String> APPROVAL_SORT = Set.of("approved_at", "target_ver", "action_id");

  /** 서비스 운영 제어(가입 문 · 상한)를 바꾸는 승인 — 서비스 관리자 본인의 패스키 다시 확인. 입력 지문에 묶인다 */
  private static final String SERVICE_CONTROL = "운영 제어";

  /** 고지 문서 새 버전 게시의 승인 — 서비스 관리자 본인의 패스키 다시 확인. 입력 지문(문서 · 시행일 · 바뀐 요지 · 전문)에 묶인다 */
  private static final String LEGAL_DOCUMENT = "고지 게시";

  /** 내 패스키 더하기 · 지우기 — 로그인한 본인이 이미 등록된 패스키로 다시 확인한다. 입력 지문(빈 묶음)에 묶인다 */
  private static final String AUTH_METHOD_CHANGE = "확인 수단 추가·삭제";

  /** 계정에 행위를 직접 켜기 · 끄기 — 역할 주기 권한으로 하는 본인의 패스키 다시 확인. 켜기는 입력 지문에, 끄기는 끌 직접 허용에 묶인다 */
  private static final String DIRECT_GRANT = "직접 허용";

  private static final String DIRECT_GRANT_REVOKE = "직접 허용 끔";

  private static final String AGENT_CONNECTION = "에이전트 연결";

  private static final Set<String> MANAGEMENT =
      Set.of(
          "역할 할당",
          "역할 할당 회수",
          "권한 역할",
          SERVICE_CONTROL,
          LEGAL_DOCUMENT,
          AUTH_METHOD_CHANGE,
          DIRECT_GRANT,
          DIRECT_GRANT_REVOKE,
          AGENT_CONNECTION);

  private final ApprovalMapper mapper;
  private final AuthorizationPort permissions;
  private final PasskeyPort passkeys;
  private final AuditLog audit;
  private final DbScope scope;
  private final Clock clock;
  private final RecordApprovalRequestService requests;
  private final RecordAccess records;
  private final ImpactPreviewPort previews;
  private final CodeHasher hasher;
  private final ProjectStatePort projects;
  private final JsonMapper json = JsonMapper.builder().build();

  ApprovalService(
      ApprovalMapper mapper,
      AuthorizationPort permissions,
      PasskeyPort passkeys,
      AuditLog audit,
      DbScope scope,
      Clock clock,
      RecordApprovalRequestService requests,
      RecordAccess records,
      ImpactPreviewPort previews,
      CodeHasher hasher,
      ProjectStatePort projects) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.passkeys = passkeys;
    this.audit = audit;
    this.scope = scope;
    this.clock = clock;
    this.requests = requests;
    this.records = records;
    this.previews = previews;
    this.hasher = hasher;
    this.projects = projects;
  }

  @Transactional
  public Challenge open(CurrentAccount current, ChallengeCreate request) {
    return AuditLog.attempt(
        audit,
        current,
        MANAGEMENT.contains(request.targetKind()) ? managementAction(request.targetKind()) : ACTION,
        request.targetId(),
        () -> openWork(current, request));
  }

  private Challenge openWork(CurrentAccount current, ChallengeCreate request) {
    scope.organization(current.organizationId());
    requireHuman(current);
    UUID projectId;
    int version;
    boolean management = MANAGEMENT.contains(request.targetKind());
    byte[] digest = null;
    UUID targetId = request.targetId();
    if (request.impactFingerprint() != null && !request.targetKind().equals(CHANGE_REQUEST)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, IMPACT_FIELD, "영향 지문은 변경 요청의 승인에만 보냅니다");
    }
    if (request.roleId() != null && !request.targetKind().equals("역할 할당")) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/role_id", "역할은 역할 할당의 승인에만 보냅니다");
    }
    if (request.approvalRequestId() != null && !RECORD_KINDS.contains(request.targetKind())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "기록의 승인에만 결재 요청을 잇습니다");
    }
    if (management) {
      projectId = request.projectId() == null ? current.organizationId() : request.projectId();
      managementPermission(
          current, request.targetKind(), request.targetId(), request.roleId(), request.projectId());
      version = 1;
      try {
        digest =
            HexFormat.of().parseHex(request.requestDigest() == null ? "" : request.requestDigest());
      } catch (IllegalArgumentException e) {
        throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "입력 지문의 꼴이 맞지 않습니다");
      }
      if (digest.length != 32 || (request.version() != 0 && request.version() != 1)) {
        throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "입력 지문과 대상 버전을 확인해 주세요");
      }
    } else if (request.approvalRequestId() != null) {
      // 결재 요청에서 연 승인 — 대상 · 버전은 요청 줄에서 읽고, 따로 보냈으면 요청 줄과 같아야 한다
      ApprovalTarget target = requestedTarget(current, request);
      requireSelfApprovalAllowed(current, authored(current, target));
      targetId = target.recordId();
      projectId = target.projectId();
      version = target.latestVersion();
    } else if (request.targetId() == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "대상이 필요합니다");
    } else if (request.targetKind().equals(CHANGE_REQUEST)) {
      ChangeRequestTarget changeRequest = approvableChangeRequest(current, request.targetId());
      requireSelfApprovalAllowed(current, changeRequest.requesterId().equals(current.accountId()));
      projectId = changeRequest.projectId();
      version = 1;
      digest = impactDigest(request.targetId(), request.impactFingerprint());
    } else if (RECORD_KINDS.contains(request.targetKind())) {
      ApprovalTarget target = approvable(current, request.targetId(), request.version());
      requireSelfApprovalAllowed(current, authored(current, target));
      projectId = target.projectId();
      version = target.latestVersion();
    } else {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "아직 승인하지 않는 대상입니다");
    }
    PasskeyPort.Started started = passkeys.start(current);
    mapper.insertChallenge(
        HexFormat.of().parseHex(started.challenge()),
        current.organizationId(),
        management
            ? request.targetKind()
            : request.targetKind().equals(CHANGE_REQUEST) ? CHANGE_REQUEST : "기록(종류 무관)",
        targetId,
        version,
        current.accountId(),
        projectId,
        digest,
        request.approvalRequestId());
    audit.allowed(current, management ? managementAction(request.targetKind()) : ACTION, targetId);
    return new Challenge(
        started.challenge(), started.expiresAt(), json.readTree(started.publicKeyJson()));
  }

  @Transactional
  public Approved approve(CurrentAccount current, ApprovalCreate request) {
    scope.organization(current.organizationId());
    return AuditLog.attempt(
        audit,
        current,
        attemptedAction(request),
        attemptedTarget(request),
        () -> approveWork(current, request));
  }

  private Approved approveWork(CurrentAccount current, ApprovalCreate request) {
    scope.organization(current.organizationId());
    requireHuman(current);
    byte[] challenge;
    try {
      challenge = HexFormat.of().parseHex(request.challengeId());
    } catch (IllegalArgumentException e) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "도전값의 꼴이 아닙니다");
    }
    ChallengeRow row = mapper.challengeForUpdate(challenge);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (row == null
        || row.usedAt() != null
        || !row.requesterId().equals(current.accountId())
        || row.issuedAt().plus(CHALLENGE_LIFETIME).isBefore(now)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인 화면을 다시 열어 주세요");
    }
    // 실행 직전에 다시 판정한다 — 화면을 연 뒤 대상이나 권한이 바뀌었으면 승인하지 않는다
    boolean changeRequest = row.targetKind().equals(CHANGE_REQUEST);
    boolean management = MANAGEMENT.contains(row.targetKind());
    String action = ACTION;
    ApprovalTarget target = null;
    boolean self;
    if (management) {
      UUID projectId = row.projectId().equals(current.organizationId()) ? null : row.projectId();
      if (request.roleId() != null && !row.targetKind().equals("역할 할당")) {
        throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/role_id", "역할은 역할 할당의 승인에만 보냅니다");
      }
      action =
          managementPermission(
              current, row.targetKind(), row.targetId(), request.roleId(), projectId);
      self = true;
    } else if (row.targetId() == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED);
    } else if (changeRequest) {
      self =
          approvableChangeRequest(current, row.targetId())
              .requesterId()
              .equals(current.accountId());
    } else {
      target = approvable(current, row.targetId(), row.targetVersion());
      UUID requestId = row.requestId();
      if (requestId != null) {
        // 도전값을 요청에서 열었으면 요청의 대상 · 버전이 도전값과 같은지 다시 본다(요청은 따로 닫지 않는다)
        requests.requireOpen(requestId, row.targetId(), row.targetVersion(), target.projectId());
      }
      self = authored(current, target);
    }
    if (!management) {
      // 화면을 연 뒤 조직 정책이 바뀌었을 수 있다 — 실행 직전에 다시 본다
      requireSelfApprovalAllowed(current, self);
    }
    if (!passkeys.confirm(
        current, request.challengeId(), json.writeValueAsString(request.credential()))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "패스키 확인에 실패했습니다");
    }
    UUID approvalId = Ids.next();
    mapper.insertApproval(
        approvalId,
        current.organizationId(),
        challenge,
        current.linkId(),
        row.targetVersion(),
        self,
        action,
        mapper.basisGrant(current.accountId(), action, row.projectId()),
        request.confirmBasis());
    mapper.markChallengeUsed(challenge);
    // 기록의 승인은 그 버전에 바로 붙는다. 변경 요청의 승인은 반영할 때 쓰인다(반영이 새 버전을 만든다)
    if (target != null
        && mapper.markApproved(target.recordId(), target.latestVersion(), approvalId) != 1) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 승인된 버전입니다");
    }
    if (target != null) {
      // 승인본이 된 판 — 옛 판을 가리키던 쪽에 재확인 대상을 연다
      records.approved(current.organizationId(), target.recordId(), target.latestVersion());
    }
    audit.allowed(current, action, row.targetId());
    return new Approved(approvalId, now, self);
  }

  /**
   * 승인은 사람이 로그인 세션에서 패스키로만 만든다 — 프로젝트 연결(에이전트) 주체는 도전값을 열지도 승인하지도 못한다. 계정 종류가 「작업」이어도 사람 세션의 증거가
   * 아니다.
   */
  private static void requireHuman(CurrentAccount current) {
    if (!current.human()) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "승인은 사람이 직접 합니다");
    }
  }

  /**
   * 요청자 = 승인자 — 조직 정책 「요청자 = 승인자 허용」이 꺼져 있으면 자기가 쓰거나 올린 것을 자기가 승인하지 못한다. 켜져 있으면 승인하고 승인 기록에 자기 승인으로
   * 남는다.
   */
  private void requireSelfApprovalAllowed(CurrentAccount current, boolean self) {
    if (self && !mapper.selfApprovalAllowed(current.organizationId())) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "조직 정책상 자기가 올린 것은 다른 사람이 승인합니다");
    }
  }

  /**
   * 기록의 승인이 자기 승인인가 — 마지막 승인본 다음 판부터 지금 판까지를 쓴 계정 가운데 승인자가 있으면 자기 승인이다. 지금 판을 쓴 한 사람만 보면 남이 한 글자만
   * 고친 뒤 자기 글을 자기가 승인할 수 있다.
   */
  private boolean authored(CurrentAccount current, ApprovalTarget target) {
    return mapper.authoredSinceApproved(target.recordId(), current.accountId());
  }

  private @Nullable ChallengeRow attemptedChallenge(ApprovalCreate request) {
    try {
      return mapper.challengeForUpdate(HexFormat.of().parseHex(request.challengeId()));
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private String attemptedAction(ApprovalCreate request) {
    ChallengeRow row = attemptedChallenge(request);
    return row != null && MANAGEMENT.contains(row.targetKind())
        ? managementAction(row.targetKind())
        : ACTION;
  }

  private @Nullable UUID attemptedTarget(ApprovalCreate request) {
    ChallengeRow row = attemptedChallenge(request);
    return row == null ? null : row.targetId();
  }

  private String managementPermission(
      CurrentAccount current,
      String targetKind,
      @Nullable UUID targetId,
      @Nullable UUID roleId,
      @Nullable UUID projectId) {
    if (targetKind.equals(AUTH_METHOD_CHANGE)) {
      // 자기 계정의 패스키 — 역할로 주지 않는 행위라 역할 판정을 하지 않는다. 승인은 이 계정 · 연결에만 묶이고 소비 쪽이 패스키 주인을 본다
      if (projectId != null || roleId != null) {
        throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "패스키 승인에는 프로젝트 · 역할을 보내지 않습니다");
      }
      return managementAction(targetKind);
    }
    if (targetKind.equals(AGENT_CONNECTION) && projectId == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/project_id", "에이전트 연결의 승인에는 프로젝트가 필요합니다");
    }
    if (targetKind.equals("역할 할당 회수") && targetId == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "회수할 할당이 필요합니다");
    }
    if (targetKind.equals(DIRECT_GRANT_REVOKE) && targetId == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "끌 권한이 필요합니다");
    }
    String action = managementAction(targetKind);
    // 역할 할당은 주는 역할의 종류로, 회수는 대상 할당의 역할 종류로 행위를 정한다 — 승인 전용 역할은 승인 역할 주기
    String roleClass =
        targetKind.equals("역할 할당") && roleId != null
            ? mapper.roleClass(roleId)
            : targetKind.equals("역할 할당 회수") ? mapper.grantRoleClass(targetId) : "일반";
    if (roleClass == null && targetKind.equals("역할 할당")) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/role_id", "줄 수 없는 역할입니다");
    }
    if (roleClass != null && !targetKind.equals("권한 역할")) {
      if (roleClass.equals("승인 전용")) {
        action = "P-APPROVER-GRANT";
      } else if (!roleClass.equals("일반")) {
        throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/role_id", "줄 수 없는 역할입니다");
      }
    }
    permissions.require(current, action, projectId);
    return action;
  }

  /**
   * 관리 승인의 행위 — 권한 역할(만들기 · 고치기)은 역할 쓰기, 운영 제어는 공개 운영 제어, 고지 게시는 고지 문서 게시, 패스키는 내 패스키, 역할 할당 · 회수와
   * 계정에 행위를 직접 켜기 · 끄기는 역할 주기
   */
  private static String managementAction(String targetKind) {
    return switch (targetKind) {
      case "권한 역할" -> "P-ROLE-WRITE";
      case SERVICE_CONTROL -> "P-OP-SERVICE-CONTROL";
      case LEGAL_DOCUMENT -> "P-OP-LEGAL-DOC";
      case AUTH_METHOD_CHANGE -> "P-AUTH-METHOD";
      case AGENT_CONNECTION -> "P-MCP-CONN";
      default -> "P-GRANT";
    };
  }

  /** 지금 승인할 수 있는 대상인지 본다 — 볼 수 없으면 없는 것으로, 할 수 없으면 까닭과 함께 */
  private ApprovalTarget approvable(CurrentAccount current, UUID recordId, int version) {
    ApprovalTarget target = mapper.target(recordId);
    if (target == null || !permissions.allowed(current, "P-VIEW-CONTENT", target.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, ACTION, target.projectId(), target.recordId());
    projects.requireWritable(target.projectId());
    if (!target.approvable() || target.trashed()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인할 수 없는 기록입니다");
    }
    if (target.latestVersion() != version) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    if (target.approved()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 승인된 버전입니다");
    }
    return target;
  }

  /** 결재 요청이 가리키는 대상 — 요청이 열려 있고, 화면이 보낸 대상 · 버전이 있으면 요청과 같아야 한다 */
  private ApprovalTarget requestedTarget(CurrentAccount current, ChallengeCreate request) {
    UUID requestId = java.util.Objects.requireNonNull(request.approvalRequestId());
    var row = requests.find(requestId);
    // 볼 수 없는 프로젝트의 결재 요청은 없는 요청과 같게 답한다 — 대상 · 버전이 맞는지도 볼 수 있는 사람에게만 가린다
    if (row == null || !permissions.allowed(current, "P-VIEW-CONTENT", row.projectId())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "결재 요청을 찾을 수 없습니다");
    }
    if ((request.targetId() != null
            && !java.util.Objects.equals(request.targetId(), row.targetId()))
        || (request.version() != 0 && request.version() != row.targetVersion())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/approval_request_id", "결재 요청의 대상 · 버전과 다릅니다");
    }
    // 닫혔거나 낡은 요청은 버전 충돌보다 먼저 422로 답한다
    requests.requireOpen(requestId, row.targetId(), row.targetVersion(), row.projectId());
    return approvable(current, row.targetId(), row.targetVersion());
  }

  /**
   * 변경 요청의 승인은 화면이 본 영향(승인 전 영향 미리보기의 지문)에 묶는다 — 1단계를 다시 계산해 지문이 다르면 409, 같으면 그 지문을 도전값의 입력 지문으로
   * 남긴다(반영이 대상을 잠근 뒤 다시 계산해 대조한다).
   */
  private byte[] impactDigest(UUID changeRequestId, @Nullable String seen) {
    if (seen == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, IMPACT_FIELD, "변경 요청의 승인에는 영향 지문이 필요합니다");
    }
    String fingerprint = previews.planForChangeRequest(changeRequestId).fingerprint();
    if (!fingerprint.equals(seen)) {
      throw MlaaException.field(
          ErrorCode.VERSION_CONFLICT, IMPACT_FIELD, "영향 범위가 바뀌었습니다 — 다시 보고 승인해 주세요");
    }
    return ConfirmationService.inputsDigest(hasher, Map.of(IMPACT_INPUT, fingerprint));
  }

  /** 지금 승인할 수 있는 변경 요청인지 본다 */
  private ChangeRequestTarget approvableChangeRequest(CurrentAccount current, UUID id) {
    ChangeRequestTarget target = mapper.changeRequest(id);
    if (target == null || !permissions.allowed(current, "P-VIEW-CONTENT", target.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    permissions.require(current, ACTION, target.projectId(), target.id());
    projects.requireWritable(target.projectId());
    if (!target.open()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 닫힌 변경 요청입니다");
    }
    return target;
  }

  @Transactional(readOnly = true)
  public ApprovalPage list(
      CurrentAccount current,
      UUID recordId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    return AuditLog.attempt(
        audit,
        current,
        ACTION,
        recordId,
        () -> listWork(current, recordId, search, filter, sort, group, page, size));
  }

  private ApprovalPage listWork(
      CurrentAccount current,
      UUID recordId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {
    scope.organization(current.organizationId());
    ApprovalTarget target = mapper.target(recordId);
    if (target == null || !permissions.allowed(current, "P-VIEW-CONTENT", target.projectId())) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    // 승인 기록은 기록 승인 행위 또는 그 프로젝트의 감사 보기로 읽는다(둘 다 없으면 승인 행위의 거부로 답한다)
    if (!permissions.allowed(current, VIEW_META, target.projectId())) {
      permissions.require(current, ACTION, target.projectId(), target.recordId());
    }
    ListConditions conditions =
        ListConditions.of(search, filter, sort, group, page, size, APPROVAL_SORT);
    List<ApprovalItem> items =
        mapper.approvals(recordId, conditions).stream()
            .map(row ->
                new ApprovalItem(
                    row.id(),
                    "패스키(같은 패스키 재확인)",
                    row.targetVersion(),
                    row.actionId(),
                    row.basisGrantId(),
                    row.self(),
                    row.at(),
                    row.accountId()))
            .toList();
    return new ApprovalPage(
        items, mapper.countApprovals(recordId, conditions), conditions.page(), conditions.size());
  }
}
