package dev.mlaa.foundation.records.domain;

/**
 * 프로젝트의 기록 종류 규칙.
 *
 * @param prefix 번호의 접두
 * @param digits 번호의 자릿수
 * @param action 그 종류의 쓰기 행위
 * @param approvable 승인 대상인가
 */
public record KindRule(String prefix, int digits, String action, boolean approvable) {}
