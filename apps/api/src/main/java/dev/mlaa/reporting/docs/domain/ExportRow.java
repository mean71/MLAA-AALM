package dev.mlaa.reporting.docs.domain;

/**
 * 프로젝트 전체 내보내기의 한 줄 — 쪽을 넘기는 열쇠와 서버가 칸을 골라 만든 JSON 글(메일 · 인증 정보 같은 칸은 식에 넣지 않는다).
 *
 * @param key 정렬 · 다음 쪽 열쇠(구역 안에서 겹치지 않는다)
 * @param doc 그 줄의 JSON
 */
public record ExportRow(String key, String doc) {}
