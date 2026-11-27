package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import org.jspecify.annotations.Nullable;

/**
 * 고지 문서의 버전 하나(이용약관 · 개인정보 처리방침 · 운영 고지). 게시한 버전은 고치지 않는다.
 *
 * @param kind 문서 종류
 * @param version 버전
 * @param body 본문
 * @param effectiveAt 시행 시각
 * @param summary 바뀐 요지
 * @param postedAt 게시 시각
 */
public record LegalNoticeVersion(
    String kind,
    int version,
    String body,
    OffsetDateTime effectiveAt,
    @Nullable String summary,
    OffsetDateTime postedAt) {}
