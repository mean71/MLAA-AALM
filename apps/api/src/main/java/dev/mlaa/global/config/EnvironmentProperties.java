package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 환경 표지 — 환경 계정과 표지 검사. 기본값을 두지 않는다(환경 파일이 정한다). */
@Validated
@ConfigurationProperties("mlaa.env")
public record EnvironmentProperties(@NotBlank String accountId, boolean markerCheck) {}
