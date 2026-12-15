package dev.mlaa.foundation.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 로그인 시작(패스키 도전값 발급) 요청의 한도와 도전값 저장소의 상한.
 *
 * @param startsPerSource 출발지 하나가 1분에 로그인을 시작할 수 있는 수 — 같은 장소 청중이 한 공인 주소를 나눠 쓰는 행사를 견디는 값(가설: 50명이
 *     1분에 두 번씩 시작해도 100번)
 * @param ceremonyCapacity 서버가 한꺼번에 맡아 두는 도전값의 수 — 닿으면 가장 오래된 것부터 버린다(가설: 한 출발지가 수명 5분 동안 만들 수 있는
 *     600개의 열여섯 배 남짓)
 */
@ConfigurationProperties("mlaa.auth.login-limit")
public record LoginLimitProperties(
    @DefaultValue("120") int startsPerSource, @DefaultValue("10000") int ceremonyCapacity) {}
