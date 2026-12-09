package dev.mlaa.reporting.docs.domain;

/**
 * 기록 종류 하나의 건수 — 영구 삭제된 것은 세지 않는다.
 *
 * @param kind 종류
 * @param active 휴지통 밖
 * @param trashed 휴지통 안
 */
public record ExportKindCount(String kind, int active, int trashed) {}
