package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * WBS 표의 작업 한 줄 — 지금 판의 칸과 계산 값(계층 번호 · 담당 이름 · 연결된 요구 번호).
 *
 * @param approved 지금 판이 승인본인가
 * @param wbsNo WBS 번호(계층 번호 — 계산)
 * @param assignee 담당 구성원의 이름(없으면 null)
 * @param requirements 연결된 요구 번호들(가운뎃점으로 이음, 없으면 null)
 */
public record WorkLine(
    UUID id,
    String no,
    int version,
    boolean approved,
    String wbsNo,
    @Nullable String name,
    @Nullable String level,
    @Nullable String done,
    @Nullable String assignee,
    @Nullable String startPlan,
    @Nullable String due,
    @Nullable String size,
    @Nullable String requirements) {}
