package dev.mlaa.alm.design.interfaces.domain;

import org.jspecify.annotations.Nullable;

/**
 * 인터페이스 목록의 조건.
 *
 * @param search 찾기 글자(번호 · 이름 · 경로 · 요약)
 * @param method 메서드(없으면 전부)
 * @param tag 묶음(태그 — 없으면 전부)
 * @param pair 짝(있음 · 없음 — 없으면 전부)
 */
public record InterfaceQuery(
    @Nullable String search,
    @Nullable String method,
    @Nullable String tag,
    @Nullable String pair) {}
