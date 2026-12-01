package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * 새로 낸 일회용 활성화 코드 — 원문은 이 값에만 있고 표에는 해시만 남는다.
 *
 * @param id 활성화 코드 ID
 * @param code 코드 원문(메일 · 응답에만)
 * @param expiresAt 기한
 */
public record IssuedCode(UUID id, String code, OffsetDateTime expiresAt) {}
