package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 메일 보내는 방식 · 보내는 주소 · 받는 주소 허용 목록(시험 환경, 비면 제한 없음) · 반송 · 불만 사건을 받는 설정 세트 이름(비면 붙이지 않음) */
@Validated
@ConfigurationProperties("mlaa.mail")
public record MailProperties(
    @NotBlank String mode,
    @NotBlank String fromAddress,
    @Nullable List<String> recipientAllowlist,
    @Nullable String configurationSet) {}
