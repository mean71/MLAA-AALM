package dev.mlaa.alm.planning.decision.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 결정 요청의 지금 버전과 계산 값. 머리 값 · 줄 · 답 · 막는 작업은 JSON 글이다.
 *
 * @param head 머리 표 한 줄(컬럼 이름 → 값)
 * @param accountId 처음 올린 사람의 계정
 */
public record DecisionRequestRow(
    UUID id,
    String no,
    int version,
    String title,
    UUID accountId,
    String head,
    String status,
    String bundle,
    String options,
    String basis,
    @Nullable String blocks,
    @Nullable String answer) {}
