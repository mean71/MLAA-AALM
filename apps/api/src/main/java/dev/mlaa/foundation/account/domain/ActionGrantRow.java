package dev.mlaa.foundation.account.domain;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정에 직접 켠 행위 한 줄.
 *
 * @param id 직접 허용
 * @param actionId 켠 행위
 * @param scopeKind 조직 · 프로젝트
 * @param projectId 프로젝트 범위일 때
 * @param state 켜짐 · 꺼짐 · 효력 없음
 * @param byId 켠 계정
 * @param byName 켠 사람 이름
 * @param basisGrantId 근거 할당
 * @param at 켠 때
 * @param samePerson 같은 사람 표지(켠 때의 사실)
 */
public record ActionGrantRow(
    UUID id,
    String actionId,
    String scopeKind,
    @Nullable UUID projectId,
    String state,
    UUID byId,
    @Nullable String byName,
    UUID basisGrantId,
    OffsetDateTime at,
    boolean samePerson) {}
