package dev.mlaa.foundation.account.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 인증번호 보내기의 잦음 제한.
 *
 * @param sendsPerSource 출발지 하나가 한 시간에 인증번호를 보낼 수 있는 수 — 같은 장소 청중이 한 공인 주소를 나눠 쓰는 행사를 견디는 값(가설)
 * @param sendsPerAccount 계정이 있는 구성원이 한 시간에 첫 접속 인증번호를 다시 받을 수 있는 수 — 출발지가 아니라 계정별
 */
@ConfigurationProperties("mlaa.signup-code")
public record SignupCodeProperties(
    @DefaultValue("100") int sendsPerSource, @DefaultValue("10") int sendsPerAccount) {}
