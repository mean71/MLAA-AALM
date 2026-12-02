package dev.mlaa.global.config;

import jakarta.validation.constraints.NotBlank;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** 결제 방식과 비밀 키. 비밀 키는 글로 바꿀 때 가린다. */
@Validated
@ConfigurationProperties("mlaa.payment")
public record PaymentProperties(@NotBlank String mode, @Nullable String secretKey) {

  @Override
  public String toString() {
    return "PaymentProperties[mode="
        + mode
        + ", secretKey="
        + (secretKey == null ? "없음" : "가림")
        + "]";
  }
}
