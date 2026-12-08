package dev.mlaa.foundation.auth.domain;

/**
 * 허용된 행위 하나가 온 곳.
 *
 * @param actionId 행위
 * @param source 역할 · 직접
 */
public record ActionSource(String actionId, String source) {}
