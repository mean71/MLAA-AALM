package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.audit.api.AuditActor;
import dev.mlaa.foundation.audit.api.AuditEntry;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.ConfirmedActor;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.auth.domain.ActivationCode;
import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.domain.StoredCredential;
import dev.mlaa.foundation.auth.dto.ActivationCheck;
import dev.mlaa.foundation.auth.dto.CeremonyResponse;
import dev.mlaa.foundation.auth.dto.MyPasskeyDtos;
import dev.mlaa.foundation.auth.dto.PasskeyRegisterRequest;
import dev.mlaa.foundation.auth.dto.PasskeyRegisterResponse;
import dev.mlaa.foundation.auth.dto.SessionCreateRequest;
import dev.mlaa.foundation.auth.dto.SessionResponse;
import dev.mlaa.foundation.auth.mapper.PasskeyMapper;
import dev.mlaa.global.common.CodeHasher;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PasskeyPort;
import dev.mlaa.global.common.RelyingParty;
import dev.mlaa.global.port.ConfirmationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.web.webauthn.api.AuthenticatorAssertionResponse;
import org.springframework.security.web.webauthn.api.AuthenticatorAttestationResponse;
import org.springframework.security.web.webauthn.api.AuthenticatorSelectionCriteria;
import org.springframework.security.web.webauthn.api.PublicKeyCredential;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialCreationOptions;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialRequestOptions;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialRpEntity;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.api.ResidentKeyRequirement;
import org.springframework.security.web.webauthn.api.UserVerificationRequirement;
import org.springframework.security.web.webauthn.jackson.WebauthnJacksonModule;
import org.springframework.security.web.webauthn.management.ImmutablePublicKeyCredentialCreationOptionsRequest;
import org.springframework.security.web.webauthn.management.ImmutablePublicKeyCredentialRequestOptionsRequest;
import org.springframework.security.web.webauthn.management.ImmutableRelyingPartyRegistrationRequest;
import org.springframework.security.web.webauthn.management.RelyingPartyAuthenticationRequest;
import org.springframework.security.web.webauthn.management.RelyingPartyPublicKey;
import org.springframework.security.web.webauthn.management.Webauthn4JRelyingPartyOperations;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 패스키 — 등록(시작 · 끝) · 로그인(시작 · 끝) · 로그인한 본인의 패스키 보기 · 더하기 · 지우기.
 *
 * <p>서명 검증은 검증 부품에 맡기고, 경로 · 본문 · 응답은 API 계약대로 여기서 맞춘다. 서버에는 패스키의 공개 쪽만 남는다. 의식의 도전값은 한 번만 쓰인다. 로그인
 * 실패는 까닭을 가르지 않고 한 모양(401)으로 답한다 — 그 계정이 있는지 드러내지 않는다.
 */
@Service
public class PasskeyService implements PasskeyPort {

  private static final Logger log = LoggerFactory.getLogger(PasskeyService.class);
  private static final Set<String> FIRST_REGISTRATION_ORIGINS = Set.of("가입", "연결 발급");

  /** 내 패스키 더하기 · 지우기 — 역할로 주지 않고 자기 계정에만(사람 승인이 계정 · 연결에 묶여 그 조건이 된다) */
  private static final String AUTH_METHOD = "P-AUTH-METHOD";

  /** 그 승인을 여는 대상 종류 */
  private static final String METHOD_TARGET = "확인 수단 추가·삭제";

  /** 로그인한 사람의 더하기 의식이 묶이는 값의 머리 — 등록 코드 의식과 섞이지 않게 */
  private static final String MY_PREFIX = "me:";

  private final PasskeyMapper mapper;
  private final PasskeyCredentialStore store;
  private final CeremonyStore ceremonies;
  private final WebSessionService sessions;
  private final AuditLog audit;
  private final CodeHasher hasher;
  private final DbScope scope;
  private final Clock clock;
  private final ConfirmationPort confirmations;
  private final RequestLedgerPort ledger;
  private final Webauthn4JRelyingPartyOperations operations;
  private final JsonMapper json =
      JsonMapper.builder().addModule(new WebauthnJacksonModule()).build();

  PasskeyService(
      PasskeyMapper mapper,
      PasskeyCredentialStore store,
      CeremonyStore ceremonies,
      WebSessionService sessions,
      AuditLog audit,
      CodeHasher hasher,
      DbScope scope,
      Clock clock,
      RelyingParty relyingParty,
      ConfirmationPort confirmations,
      RequestLedgerPort ledger) {
    this.mapper = mapper;
    this.store = store;
    this.ceremonies = ceremonies;
    this.sessions = sessions;
    this.audit = audit;
    this.hasher = hasher;
    this.scope = scope;
    this.clock = clock;
    this.confirmations = confirmations;
    this.ledger = ledger;
    this.operations =
        new Webauthn4JRelyingPartyOperations(
            store,
            store,
            PublicKeyCredentialRpEntity.builder()
                .id(relyingParty.id())
                .name(relyingParty.name())
                .build(),
            relyingParty.allowedOrigins());
    // 발견 가능한 패스키로만, 사용자 확인(생체 · PIN)은 꼭
    this.operations.setCustomizeCreationOptions(options ->
        options.authenticatorSelection(
            AuthenticatorSelectionCriteria.builder()
                .residentKey(ResidentKeyRequirement.REQUIRED)
                .userVerification(UserVerificationRequirement.REQUIRED)
                .build()));
    this.operations.setCustomizeRequestOptions(
        options -> options.userVerification(UserVerificationRequirement.REQUIRED));
  }

  // ---------------------------------------------------------------- 활성화 코드 확인

  /** 첫 접속 화면이 코드를 받아 열 때 — 쓸 수 있는 코드인지와, 열릴 계정 · 이메일 인증 여부 */
  @Transactional(readOnly = true)
  public ActivationCheck.Response checkActivation(String activationCode) {
    byte[] codeHash = hasher.plain(activationCode.strip());
    scope.authLookup(codeHash);
    ActivationCode code = mapper.activationByHash(codeHash);
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (code == null
        || code.usedAt() != null
        || code.revokedAt() != null
        || !code.expiresAt().isAfter(now)
        || !FIRST_REGISTRATION_ORIGINS.contains(code.origin())) {
      return new ActivationCheck.Response(false, null, null, null);
    }
    scope.organization(code.organizationId());
    LinkedAccount account = mapper.linkedAccount(code.linkId());
    if (account == null || !account.usable()) {
      return new ActivationCheck.Response(false, null, null, null);
    }
    return new ActivationCheck.Response(
        true,
        account.memberName() + " · " + account.kind(),
        account.kind(),
        account.emailVerifiedAt() != null);
  }

  // ---------------------------------------------------------------- 등록

  @Transactional
  public CeremonyResponse startRegistration(String activationCode) {
    byte[] codeHash = hasher.plain(activationCode.strip());
    Registration registration = registrationTarget(codeHash, false);
    store.registering(
        new PasskeyCredentialStore.Target(
            registration.account(), registration.code().organizationId()));
    try {
      PublicKeyCredentialCreationOptions options =
          operations.createPublicKeyCredentialCreationOptions(
              new ImmutablePublicKeyCredentialCreationOptionsRequest(
                  UsernamePasswordAuthenticationToken.authenticated(
                      registration.account().accountId().toString(), null, List.of())));
      String ceremonyId = hasher.randomToken();
      Instant expiresAt = ceremonies.put(ceremonyId, options, CodeHasher.hex(codeHash));
      return new CeremonyResponse(ceremonyId, expiresAt, json.valueToTree(options));
    } finally {
      store.clear();
    }
  }

  @Transactional
  public PasskeyRegisterResponse finishRegistration(PasskeyRegisterRequest request) {
    byte[] codeHash = hasher.plain(request.activationCode().strip());
    CeremonyStore.Entry ceremony = ceremonies.take(request.ceremonyId());
    if (ceremony == null
        || !(ceremony.options() instanceof PublicKeyCredentialCreationOptions options)
        || !CodeHasher.hex(codeHash).equals(ceremony.binding())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "등록을 처음부터 다시 해 주세요");
    }
    PublicKeyCredential<AuthenticatorAttestationResponse> credential;
    try {
      credential = json.treeToValue(request.credential(), new TypeReference<>() {});
    } catch (RuntimeException e) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "패스키 등록 결과를 읽을 수 없습니다");
    }
    Registration registration = registrationTarget(codeHash, true);
    UUID organizationId = registration.code().organizationId();
    // 자격 ID는 서비스 전체에서 하나 — 다른 조직의 줄도 이 키로는 보인다
    scope.authLookup(credential.getRawId().getBytes());
    if (mapper.credentialById(credential.getRawId().getBytes()) != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 등록된 패스키입니다");
    }
    store.registering(new PasskeyCredentialStore.Target(registration.account(), organizationId));
    UUID authenticatorId;
    try {
      operations.registerCredential(
          new ImmutableRelyingPartyRegistrationRequest(
              options,
              new RelyingPartyPublicKey(
                  credential, request.deviceLabel() == null ? "" : request.deviceLabel())));
      authenticatorId = store.savedId();
    } catch (MlaaException e) {
      throw e;
    } catch (RuntimeException e) {
      log.info("패스키 등록 검증 실패 — 예외 종류 {}", e.getClass().getName());
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "패스키 등록 결과를 확인하지 못했습니다");
    } finally {
      store.clear();
    }
    if (authenticatorId == null) {
      throw new IllegalStateException("등록한 확인 수단이 없다");
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    mapper.markActivationUsed(registration.code().id(), authenticatorId, now);
    if (registration.code().origin().equals("가입")) {
      mapper.markSignupDone(organizationId, now);
    }
    audit.allowed(
        AuditActor.beforeSession(organizationId, registration.account().accountId()),
        AuditEntry.of("P-PREAUTH-SIGNUP", authenticatorId));
    return new PasskeyRegisterResponse(authenticatorId, registration.account().accountId());
  }

  /**
   * 등록 코드가 가리키는 대상.
   *
   * @param code 코드 기록
   * @param account 패스키를 등록할 계정 연결
   */
  private record Registration(ActivationCode code, LinkedAccount account) {}

  /** 코드가 쓸 수 있는지 보고 대상을 읽는다 — 조직 맥락도 여기서 건다 */
  private Registration registrationTarget(byte[] codeHash, boolean lock) {
    scope.authLookup(codeHash);
    ActivationCode code = mapper.activationByHash(codeHash);
    if (code != null) {
      scope.organization(code.organizationId());
      if (lock) {
        code = mapper.activationForUpdate(code.id());
      }
    }
    OffsetDateTime now = OffsetDateTime.now(clock);
    if (code == null
        || code.usedAt() != null
        || code.revokedAt() != null
        || !code.expiresAt().isAfter(now)
        || !FIRST_REGISTRATION_ORIGINS.contains(code.origin())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "등록 코드를 쓸 수 없습니다");
    }
    LinkedAccount account = mapper.linkedAccount(code.linkId());
    if (account == null || !account.usable() || account.emailVerifiedAt() == null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "등록 코드를 쓸 수 없습니다");
    }
    // 강한 수단이 하나도 없을 때의 첫 등록만
    if (mapper.activeCredentials(code.linkId()) > 0) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 패스키가 등록된 계정입니다");
    }
    return new Registration(code, account);
  }

  // ---------------------------------------------------------------- 재확인(로그인한 사람의 패스키를 한 번 더)

  @Override
  public Started start(CurrentAccount current) {
    PublicKeyCredentialRequestOptions options =
        operations.createCredentialRequestOptions(
            new ImmutablePublicKeyCredentialRequestOptionsRequest(null));
    String challenge = HexFormat.of().formatHex(options.getChallenge().getBytes());
    Instant expiresAt =
        ceremonies.put("confirm:" + challenge, options, current.linkId().toString());
    return new Started(challenge, json.writeValueAsString(options), expiresAt);
  }

  @Override
  public boolean confirm(CurrentAccount current, String challenge, String credentialJson) {
    CeremonyStore.Entry ceremony = ceremonies.take("confirm:" + challenge);
    if (ceremony == null
        || !(ceremony.options() instanceof PublicKeyCredentialRequestOptions options)
        || !current.linkId().toString().equals(ceremony.binding())) {
      return false;
    }
    try {
      PublicKeyCredential<AuthenticatorAssertionResponse> credential =
          json.readValue(credentialJson, new TypeReference<>() {});
      StoredCredential stored = mapper.credentialById(credential.getRawId().getBytes());
      // 지금 로그인한 그 계정 연결에 등록된 패스키여야 한다 — 같은 조직의 다른 사람의 패스키는 통하지 않는다
      if (stored == null || !stored.linkId().equals(current.linkId())) {
        return false;
      }
      PublicKeyCredentialUserEntity user =
          operations.authenticate(new RelyingPartyAuthenticationRequest(options, credential));
      return user != null && user.getName().equals(current.accountId().toString());
    } catch (RuntimeException e) {
      log.info("패스키 재확인 실패 — 예외 종류 {}", e.getClass().getName());
      return false;
    }
  }

  // ---------------------------------------------------------------- 내 패스키(로그인한 본인)

  /** 내 패스키 목록 — 사람 세션의 자기 계정 연결 것만 */
  @Transactional(readOnly = true)
  public MyPasskeyDtos.Page myPasskeys(CurrentAccount current) {
    requireHuman(current, "P-SELF", null);
    scope.organization(current.organizationId());
    return new MyPasskeyDtos.Page(
        mapper.myCredentials(current.linkId()).stream()
            .map(row ->
                new MyPasskeyDtos.Item(
                    row.id(),
                    row.kind(),
                    row.label(),
                    row.backupEligible(),
                    row.addedAt(),
                    row.lastUsed(),
                    row.removedAt()))
            .toList());
  }

  /** 패스키 더하기의 시작 — 이미 이 계정에 있는 패스키는 다시 만들지 않게 기기에 알린다 */
  @Transactional
  public CeremonyResponse startAdding(CurrentAccount current) {
    requireHuman(current, AUTH_METHOD, null);
    scope.organization(current.organizationId());
    LinkedAccount account = mapper.linkedAccount(current.linkId());
    if (account == null || !account.usable()) {
      throw new MlaaException(ErrorCode.UNAUTHENTICATED);
    }
    store.registering(new PasskeyCredentialStore.Target(account, current.organizationId()));
    try {
      PublicKeyCredentialCreationOptions options =
          operations.createPublicKeyCredentialCreationOptions(
              new ImmutablePublicKeyCredentialCreationOptionsRequest(
                  UsernamePasswordAuthenticationToken.authenticated(
                      account.accountId().toString(), null, List.of())));
      String ceremonyId = hasher.randomToken();
      Instant expiresAt = ceremonies.put(ceremonyId, options, MY_PREFIX + current.linkId());
      return new CeremonyResponse(ceremonyId, expiresAt, json.valueToTree(options));
    } finally {
      store.clear();
    }
  }

  /** 패스키 더하기의 끝 — 이미 등록된 패스키로 다시 확인한 승인을 같은 처리에서 소비하고 새 패스키를 저장한다. 의식은 이 계정 연결이 시작한 것만 받는다. */
  @Transactional
  public MyPasskeyDtos.Added finishAdding(
      CurrentAccount current, MyPasskeyDtos.AddRequest request, RequestLedgerPort.Key key) {
    requireHuman(current, AUTH_METHOD, null);
    return AuditLog.attempt(
        audit,
        current,
        AUTH_METHOD,
        null,
        () -> {
          scope.organization(current.organizationId());
          MyPasskeyDtos.Added earlier = ledger.begin(current, key, MyPasskeyDtos.Added.class);
          if (earlier != null) {
            return earlier;
          }
          confirmations.consume(current, request.approvalId(), methodBinding(null), key.value());
          CeremonyStore.Entry ceremony = ceremonies.take(request.ceremonyId());
          if (ceremony == null
              || !(ceremony.options() instanceof PublicKeyCredentialCreationOptions options)
              || !(MY_PREFIX + current.linkId()).equals(ceremony.binding())) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "등록을 처음부터 다시 해 주세요");
          }
          PublicKeyCredential<AuthenticatorAttestationResponse> credential;
          try {
            credential = json.treeToValue(request.credential(), new TypeReference<>() {});
          } catch (RuntimeException e) {
            throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "패스키 등록 결과를 읽을 수 없습니다");
          }
          LinkedAccount account = mapper.linkedAccount(current.linkId());
          if (account == null || !account.usable()) {
            throw new MlaaException(ErrorCode.UNAUTHENTICATED);
          }
          // 자격 ID는 서비스 전체에서 하나 — 다른 조직의 줄도 이 키로는 보인다
          scope.authLookup(credential.getRawId().getBytes());
          if (mapper.credentialById(credential.getRawId().getBytes()) != null) {
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 등록된 패스키입니다");
          }
          store.registering(new PasskeyCredentialStore.Target(account, current.organizationId()));
          UUID authenticatorId;
          try {
            operations.registerCredential(
                new ImmutableRelyingPartyRegistrationRequest(
                    options,
                    new RelyingPartyPublicKey(
                        credential, request.deviceLabel() == null ? "" : request.deviceLabel())));
            authenticatorId = store.savedId();
          } catch (MlaaException e) {
            throw e;
          } catch (RuntimeException e) {
            log.info("패스키 더하기 검증 실패 — 예외 종류 {}", e.getClass().getName());
            throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "패스키 등록 결과를 확인하지 못했습니다");
          } finally {
            store.clear();
          }
          if (authenticatorId == null) {
            throw new IllegalStateException("등록한 확인 수단이 없다");
          }
          audit.allowed(current, AUTH_METHOD, authenticatorId);
          MyPasskeyDtos.Added result = new MyPasskeyDtos.Added(authenticatorId);
          ledger.complete(current, key, result);
          return result;
        });
  }

  /** 패스키 지우기 — 다시 확인한 승인이 이 패스키에 묶여 있어야 하고, 마지막 하나는 지우지 못한다 */
  @Transactional
  public MyPasskeyDtos.Removed remove(
      CurrentAccount current, UUID authenticatorId, UUID approvalId, RequestLedgerPort.Key key) {
    requireHuman(current, AUTH_METHOD, authenticatorId);
    return AuditLog.attempt(
        audit,
        current,
        AUTH_METHOD,
        authenticatorId,
        () -> {
          scope.organization(current.organizationId());
          MyPasskeyDtos.Removed earlier = ledger.begin(current, key, MyPasskeyDtos.Removed.class);
          if (earlier != null) {
            return earlier;
          }
          List<UUID> active = mapper.lockActiveCredentials(current.linkId());
          if (!active.contains(authenticatorId)) {
            // 남의 패스키 · 이미 지운 패스키는 보이지 않는 것으로
            throw new MlaaException(ErrorCode.NOT_VISIBLE);
          }
          if (active.size() <= 1) {
            throw new MlaaException(
                ErrorCode.VALUE_CHECK_FAILED, "마지막 하나 남은 패스키는 지울 수 없습니다 — 다른 패스키를 먼저 더해 주세요");
          }
          confirmations.consume(current, approvalId, methodBinding(authenticatorId), key.value());
          if (mapper.removeCredential(authenticatorId, current.linkId()) != 1) {
            throw new IllegalStateException("잠근 패스키를 지우지 못했다");
          }
          audit.allowed(current, AUTH_METHOD, authenticatorId);
          MyPasskeyDtos.Removed result = new MyPasskeyDtos.Removed(authenticatorId);
          ledger.complete(current, key, result);
          return result;
        });
  }

  /** 확인 수단 더하기 · 지우기의 승인 묶음 — 입력은 비어 있고(지문 = 빈 묶음), 지우기는 그 패스키에 묶인다 */
  private static ConfirmationPort.Binding methodBinding(@Nullable UUID authenticatorId) {
    return new ConfirmationPort.Binding(
        AUTH_METHOD, METHOD_TARGET, authenticatorId, 1, null, Map.of());
  }

  /** 내 패스키는 사람이 로그인 세션에서만 다룬다 — 에이전트 연결은 거부하고 감사에 남긴다 */
  private void requireHuman(CurrentAccount current, String action, @Nullable UUID target) {
    if (!current.human()) {
      audit.denied(current, action, target, DenyReason.ACTION_NOT_PERMITTED);
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "사람이 직접 합니다").audited();
    }
  }

  private MlaaException unknownLogin() {
    audit.unknownLoginDenied();
    return new MlaaException(ErrorCode.UNAUTHENTICATED).audited();
  }

  private MlaaException loginDenied(StoredCredential stored, @Nullable LinkedAccount account) {
    if (account == null) {
      return unknownLogin();
    }
    audit.denied(
        ConfirmedActor.storedAccount(stored.organizationId(), account.accountId()),
        AuditEntry.of("P-PREAUTH-LOGIN", stored.id()),
        null);
    return new MlaaException(ErrorCode.UNAUTHENTICATED).audited();
  }

  // ---------------------------------------------------------------- 로그인

  public CeremonyResponse startLogin() {
    PublicKeyCredentialRequestOptions options =
        operations.createCredentialRequestOptions(
            new ImmutablePublicKeyCredentialRequestOptionsRequest(null));
    String ceremonyId = hasher.randomToken();
    Instant expiresAt = ceremonies.put(ceremonyId, options, null);
    return new CeremonyResponse(ceremonyId, expiresAt, json.valueToTree(options));
  }

  /**
   * 로그인 결과.
   *
   * @param response 응답 본문
   * @param token 세션 쿠키에 실을 값
   * @param maxAgeSeconds 쿠키의 수명
   */
  public record LoggedIn(SessionResponse response, String token, long maxAgeSeconds) {}

  @Transactional
  public LoggedIn finishLogin(SessionCreateRequest request) {
    CeremonyStore.Entry ceremony = ceremonies.take(request.ceremonyId());
    if (ceremony == null
        || !(ceremony.options() instanceof PublicKeyCredentialRequestOptions options)) {
      throw unknownLogin();
    }
    PublicKeyCredential<AuthenticatorAssertionResponse> credential;
    try {
      credential = json.treeToValue(request.credential(), new TypeReference<>() {});
    } catch (RuntimeException e) {
      throw unknownLogin();
    }
    byte[] credentialId = credential.getRawId().getBytes();
    // 조직을 아직 모른다 — 자격 ID에 묶인 한 줄만 읽고, 그 줄의 조직으로 맥락을 건 뒤에 쓴다
    scope.authLookup(credentialId);
    StoredCredential stored = mapper.credentialById(credentialId);
    if (stored == null) {
      throw unknownLogin();
    }
    scope.organization(stored.organizationId());
    LinkedAccount account = mapper.linkedAccount(stored.linkId());
    if (account == null || !account.usable()) {
      throw loginDenied(stored, account);
    }
    @Nullable PublicKeyCredentialUserEntity user;
    try {
      user = operations.authenticate(new RelyingPartyAuthenticationRequest(options, credential));
    } catch (RuntimeException e) {
      log.info("패스키 로그인 검증 실패 — 예외 종류 {}", e.getClass().getName());
      throw loginDenied(stored, account);
    }
    // 기기가 돌려준 사용자 핸들이 있으면 자격의 계정과 같아야 한다
    var handle = credential.getResponse().getUserHandle();
    if (user == null
        || !user.getName().equals(account.accountId().toString())
        || (handle != null
            && !HexFormat.of().formatHex(handle.getBytes()).equals(account.userHandle()))) {
      throw loginDenied(stored, account);
    }
    WebSessionService.Created session = sessions.create(stored.organizationId(), account);
    audit.allowed(
        AuditActor.beforeSession(stored.organizationId(), account.accountId()),
        AuditEntry.of("P-PREAUTH-LOGIN", stored.id()));
    return new LoggedIn(
        new SessionResponse(
            account.accountId(),
            account.kind(),
            account.memberName(),
            stored.organizationId(),
            session.expiresAt(),
            session.idleExpiresAt()),
        session.token(),
        session.maxAgeSeconds());
  }
}
