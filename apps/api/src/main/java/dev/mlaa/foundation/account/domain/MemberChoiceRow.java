package dev.mlaa.foundation.account.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정에 이을 구성원 한 줄.
 *
 * @param id 구성원
 * @param name 표시 이름
 * @param email 이메일
 * @param accountId 지금 이어진 계정 — 없으면 null
 */
public record MemberChoiceRow(UUID id, String name, String email, @Nullable UUID accountId) {}
