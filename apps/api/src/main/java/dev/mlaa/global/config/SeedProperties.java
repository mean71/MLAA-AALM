package dev.mlaa.global.config;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 시험 자료 — 운영에서는 켤 수 없다 */
@Validated
@ConfigurationProperties("mlaa.seed")
public record SeedProperties(boolean enabled, @Nullable String dataset) {}
