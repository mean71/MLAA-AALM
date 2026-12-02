package dev.mlaa.foundation.auth.service;

import dev.mlaa.foundation.auth.domain.LinkedAccount;
import dev.mlaa.foundation.auth.domain.StoredCredential;
import dev.mlaa.foundation.auth.mapper.PasskeyMapper;
import dev.mlaa.global.common.Ids;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.security.web.webauthn.api.AuthenticatorTransport;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.CredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutableCredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCose;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialType;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.management.PublicKeyCredentialUserEntityRepository;
import org.springframework.security.web.webauthn.management.UserCredentialRepository;
import org.springframework.stereotype.Component;

/**
 * 검증 부품이 쓰는 저장소 둘을 우리 표로 채운다 — 자격은 확인 수단 표에, 사용자는 계정(사용자 핸들)에서.
 *
 * <p>검증 부품은 「누구의 자격인지」를 인자로 넘기지 않는다. 등록할 때는 부르는 쪽이 {@link #registering}으로 대상을 먼저 알려 둔다(그 호출이 끝날
 * 때까지, 같은 스레드). 모든 읽기와 쓰기는 부르는 쪽이 걸어 둔 DB 범위 안에서 돈다.
 */
@Component
class PasskeyCredentialStore
    implements UserCredentialRepository, PublicKeyCredentialUserEntityRepository {

  /**
   * 지금 등록 중인 대상.
   *
   * @param account 계정 연결과 그 계정
   * @param organizationId 조직
   */
  record Target(LinkedAccount account, UUID organizationId) {}

  private static final HexFormat HEX = HexFormat.of();

  private final PasskeyMapper mapper;
  private static final ThreadLocal<@Nullable Target> TARGET = new ThreadLocal<>();
  private static final ThreadLocal<@Nullable UUID> SAVED = new ThreadLocal<>();

  PasskeyCredentialStore(PasskeyMapper mapper) {
    this.mapper = mapper;
  }

  /** 등록 대상을 알려 둔다 — 끝나면 반드시 {@link #clear} */
  void registering(Target value) {
    TARGET.set(value);
    SAVED.remove();
  }

  /** 방금 넣은 확인 수단의 ID */
  @Nullable UUID savedId() {
    return SAVED.get();
  }

  void clear() {
    TARGET.remove();
    SAVED.remove();
  }

  // ---- 자격

  @Override
  public @Nullable CredentialRecord findByCredentialId(Bytes credentialId) {
    StoredCredential row = mapper.credentialById(credentialId.getBytes());
    return row == null ? null : record(row);
  }

  @Override
  public List<CredentialRecord> findByUserId(Bytes userId) {
    return mapper.credentialsByHandle(userId.getBytes()).stream().map(this::record).toList();
  }

  @Override
  public void save(CredentialRecord record) {
    StoredCredential existing = mapper.credentialById(record.getCredentialId().getBytes());
    if (existing != null) {
      mapper.updateCredentialUse(
          existing.id(),
          record.getSignatureCount(),
          record.isUvInitialized(),
          record.isBackupState());
      return;
    }
    Target current = TARGET.get();
    Bytes attestation = record.getAttestationObject();
    if (current == null || attestation == null) {
      throw new IllegalStateException("등록 대상 없이 자격을 넣을 수 없다");
    }
    Bytes clientData = record.getAttestationClientDataJSON();
    UUID id = Ids.next();
    mapper.insertCredential(
        id,
        current.organizationId(),
        current.account().linkId(),
        record.getCredentialId().getBytes(),
        record.getPublicKey().getBytes(),
        record.getSignatureCount(),
        attestation.getBytes(),
        clientData == null ? null : clientData.getBytes(),
        String.join(
            ",", record.getTransports().stream().map(AuthenticatorTransport::getValue).toList()),
        record.isUvInitialized(),
        record.isBackupEligible(),
        record.isBackupState(),
        record.getLabel() == null || record.getLabel().isBlank()
            ? null
            : record.getLabel().strip());
    SAVED.set(id);
  }

  @Override
  public void delete(Bytes credentialId) {
    throw new UnsupportedOperationException("자격과 계정은 이 길로 지우지 않는다");
  }

  private CredentialRecord record(StoredCredential row) {
    Set<AuthenticatorTransport> transports = new HashSet<>();
    String joined = row.transports();
    if (joined != null && !joined.isBlank()) {
      Arrays.stream(joined.split(","))
          .map(AuthenticatorTransport::valueOf)
          .forEach(transports::add);
    }
    Instant created = row.addedAt().toInstant();
    String attestation = row.attestationObject();
    String clientData = row.clientData();
    String handle = row.userHandle();
    ImmutableCredentialRecord.ImmutableCredentialRecordBuilder builder =
        ImmutableCredentialRecord.builder()
            .credentialType(PublicKeyCredentialType.PUBLIC_KEY)
            .credentialId(new Bytes(HEX.parseHex(row.credentialId())))
            .userEntityUserId(new Bytes(handle == null ? new byte[0] : HEX.parseHex(handle)))
            .publicKey(new ImmutablePublicKeyCose(HEX.parseHex(row.publicKey())))
            .signatureCount(row.signCount())
            .uvInitialized(row.uvInitialized())
            .transports(transports)
            .backupEligible(row.backupEligible())
            .backupState(row.backupState())
            .created(created)
            .lastUsed(row.lastUsed() == null ? created : row.lastUsed().toInstant())
            .label(row.label() == null ? "" : row.label());
    if (attestation != null) {
      builder.attestationObject(new Bytes(HEX.parseHex(attestation)));
    }
    if (clientData != null) {
      builder.attestationClientDataJSON(new Bytes(HEX.parseHex(clientData)));
    }
    return builder.build();
  }

  // ---- 사용자

  /** 등록 선택지를 낼 때 부품이 부른다 — 알려 둔 대상의 계정을 준다(이름은 사람이 알아보는 이메일) */
  @Override
  public @Nullable PublicKeyCredentialUserEntity findByUsername(String username) {
    Target current = TARGET.get();
    if (current == null || !current.account().accountId().toString().equals(username)) {
      return null;
    }
    LinkedAccount account = current.account();
    return ImmutablePublicKeyCredentialUserEntity.builder()
        .id(new Bytes(HEX.parseHex(account.userHandle())))
        .name(account.email())
        .displayName(account.memberName())
        .build();
  }

  /** 로그인 검증 끝에 부품이 부른다 — 이름 칸에 계정 ID를 실어 돌려준다 */
  @Override
  public @Nullable PublicKeyCredentialUserEntity findById(Bytes id) {
    LinkedAccount account = mapper.linkedAccountByHandle(id.getBytes());
    if (account == null) {
      return null;
    }
    return ImmutablePublicKeyCredentialUserEntity.builder()
        .id(id)
        .name(account.accountId().toString())
        .displayName(account.memberName())
        .build();
  }

  @Override
  public void save(PublicKeyCredentialUserEntity userEntity) {
    throw new UnsupportedOperationException("계정은 가입과 발급으로만 만든다");
  }
}
