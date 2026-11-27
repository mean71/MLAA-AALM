package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 이메일 인증번호 한 번. 번호와 주소는 해시로만 있다.
 *
 * @param id 인증번호 기록 ID
 * @param organizationId 조직(가입 용도면 아직 없다)
 * @param memberId 이 번호를 쓴 구성원(가입이 끝나면 적힌다)
 * @param addressHash 보낸 주소의 해시(16진 글)
 * @param codeHash 번호의 해시(16진 글)
 * @param expiresAt 기한
 * @param tries 틀린 횟수
 * @param usedAt 맞힌 때
 * @param purpose 용도
 */
public record EmailCode(
    UUID id,
    @Nullable UUID organizationId,
    @Nullable UUID memberId,
    String addressHash,
    String codeHash,
    OffsetDateTime expiresAt,
    int tries,
    @Nullable OffsetDateTime usedAt,
    String purpose) {}
