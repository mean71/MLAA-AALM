package dev.mlaa.foundation.auth.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 내 계정 연결의 확인 수단 한 줄 — 보안 설정 화면이 읽는 칸만.
 *
 * @param id 확인 수단
 * @param kind 확인 수단 종류
 * @param label 사람이 붙인 기기 이름
 * @param backupEligible 여러 기기에 동기화될 수 있는 자격인가(등록 때 정해짐)
 * @param addedAt 등록한 때
 * @param lastUsed 마지막으로 쓴 때
 * @param removedAt 지운 때
 */
public record MyCredential(
    UUID id,
    String kind,
    @Nullable String label,
    boolean backupEligible,
    OffsetDateTime addedAt,
    @Nullable OffsetDateTime lastUsed,
    @Nullable OffsetDateTime removedAt) {}
