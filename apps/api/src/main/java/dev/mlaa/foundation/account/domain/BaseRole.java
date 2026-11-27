package dev.mlaa.foundation.account.domain;

import java.util.UUID;

/**
 * 제품 기본 역할 한 줄(조직에 속하지 않는 역할).
 *
 * @param id 역할
 * @param version 지금 버전
 */
public record BaseRole(UUID id, int version) {}
