package dev.mlaa.global.config;

import jakarta.validation.constraints.NotNull;
import java.time.Duration;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 파일 저장소 — 켜는 날 버킷 이름이 있어야 한다 */
@Validated
@ConfigurationProperties("mlaa.storage")
public record StorageProperties(
    boolean enabled,
    @Nullable String bucket,
    boolean pathStyle,
    @NotNull Duration presignTtlDownload,
    @NotNull Duration presignTtlUpload) {}
