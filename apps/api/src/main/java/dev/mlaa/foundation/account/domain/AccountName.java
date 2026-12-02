package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 계정과 그 계정에 지금 이어진 구성원의 이름.
 *
 * @param accountId 계정
 * @param name 구성원 이름
 */
public record AccountName(UUID accountId, String name) {}
