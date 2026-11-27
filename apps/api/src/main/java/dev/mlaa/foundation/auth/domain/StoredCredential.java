package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 저장된 패스키 자격 한 줄. 이진 값은 16진 글로 읽는다.
 *
 * @param id 확인 수단
 * @param organizationId 조직
 * @param linkId 등록한 계정 연결
 * @param credentialId 자격 ID
 * @param publicKey 공개 키
 * @param signCount 서명 횟수
 * @param attestationObject 등록 때의 증명 객체
 * @param clientData 등록 때의 클라이언트 자료
 * @param transports 전송 수단(쉼표로 이은 글)
 * @param uvInitialized 사용자 확인을 한 적이 있는가
 * @param backupEligible 백업될 수 있는가
 * @param backupState 지금 백업돼 있는가
 * @param label 이름
 * @param addedAt 등록한 때
 * @param lastUsed 마지막으로 쓴 때
 * @param userHandle 계정의 사용자 핸들(조직 맥락이 없으면 비어 있다)
 */
public record StoredCredential(
    UUID id,
    UUID organizationId,
    UUID linkId,
    String credentialId,
    String publicKey,
    long signCount,
    @Nullable String attestationObject,
    @Nullable String clientData,
    @Nullable String transports,
    boolean uvInitialized,
    boolean backupEligible,
    boolean backupState,
    @Nullable String label,
    OffsetDateTime addedAt,
    @Nullable OffsetDateTime lastUsed,
    @Nullable String userHandle) {}
