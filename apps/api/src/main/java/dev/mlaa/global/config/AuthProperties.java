package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 패스키 소속 이름과 허용 출처 */
@Validated
@ConfigurationProperties("mlaa.auth")
public record AuthProperties(
    @NotBlank String rpId,
    @NotBlank String rpName,
    @NotEmpty List<String> allowedOrigins,
    @NotBlank @Size(min = 32) String codeHashKey) {}
