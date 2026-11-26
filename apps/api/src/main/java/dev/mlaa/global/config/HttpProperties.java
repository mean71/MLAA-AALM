package dev.mlaa.global.config;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.net.URI;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 공개 주소와 허용 호스트 */
@Validated
@ConfigurationProperties("mlaa.http")
public record HttpProperties(@NotNull URI publicBaseUrl, @NotEmpty List<String> allowedHosts) {}
