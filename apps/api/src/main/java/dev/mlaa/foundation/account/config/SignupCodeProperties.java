package dev.mlaa.foundation.account.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 인증번호 보내기의 잦음 제한.
 *
 * @param sendsPerSource 출발지 하나가 한 시간에 인증번호를 보낼 수 있는 수
 */
@ConfigurationProperties("mlaa.signup-code")
public record SignupCodeProperties(@DefaultValue("20") int sendsPerSource) {}
