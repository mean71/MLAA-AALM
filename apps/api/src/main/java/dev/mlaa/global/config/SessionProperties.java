package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 세션 쿠키 이름과 보안 속성 */
@Validated
@ConfigurationProperties("mlaa.session")
public record SessionProperties(@NotBlank String cookieName, boolean cookieSecure) {}
