package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** AWS 지역 · 대역 주소 · 자격 방식. 대역 주소는 local에서 대역을 쓰는 날만 있다. */
@Validated
@ConfigurationProperties("mlaa.aws")
public record AwsProperties(
    @NotBlank String region, @Nullable String endpointOverride, @NotBlank String credentialsMode) {}
