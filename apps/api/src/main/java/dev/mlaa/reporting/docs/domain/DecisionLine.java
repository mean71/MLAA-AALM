package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 의사결정 관리대장의 결정 한 줄 — 지금 판과 계산 값.
 *
 * @param status 보이는 상태(제안 · 승인 · 반려 · 폐기)
 * @param superseded 대체 표시(없으면 null)
 * @param ownerName 담당 구성원 이름(없으면 null)
 * @param clauses 조항(JSON 배열 글 — no · text)
 * @param outgoing 이 결정이 대체 · 보완한 결정(JSON 배열 글 — kind · no · clause)
 * @param incoming 이 결정을 대체 · 보완한 결정(JSON 배열 글 — kind · no · clause)
 * @param requirements 이어진 요구 번호(쉼표로, 없으면 null)
 */
public record DecisionLine(
    UUID id,
    String no,
    int version,
    boolean approved,
    @Nullable String title,
    String fieldValues,
    String status,
    @Nullable String superseded,
    @Nullable String ownerName,
    String clauses,
    String outgoing,
    String incoming,
    @Nullable String requirements) {}
