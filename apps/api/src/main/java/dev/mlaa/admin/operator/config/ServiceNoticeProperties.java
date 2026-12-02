package dev.mlaa.admin.operator.config;

import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 공개 페이지에 보이는 운영 고지 값 — 로그인 전 화면의 바닥에 실린다. 문의 주소는 개인 메일이라 저장소에 두지 않고 환경 값으로만 받는다.
 *
 * @param operator 운영 주체(개인 — 사업자 등록 없음)
 * @param contactEmail 문의 주소 — 비면 공개 페이지에 문의 줄이 빠진다
 * @param scope 제공 범위
 * @param period 운영 기간
 */
@ConfigurationProperties("mlaa.notice")
public record ServiceNoticeProperties(
    @Nullable String operator,
    @Nullable String contactEmail,
    @Nullable String scope,
    @Nullable String period) {}
