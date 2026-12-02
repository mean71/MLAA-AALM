package dev.mlaa.reporting.docs.domain;

/**
 * 요구사항 추적표 요약의 셈 — 추적표에 실리는 요구 전부(쪽과 무관).
 *
 * @param requirements 요구 수
 * @param approved 지금 버전이 승인본인 요구 수
 * @param criteria 수용 기준 줄 수
 * @param noVerify 검증 방법 없음(요구 수)
 * @param noCase 시험 케이스 없음(요구 수)
 * @param noDesign 받은 설계 없음(요구 수)
 * @param staleRequirements 낡은 연결이 하나라도 있는 요구 수
 * @param staleLinks 낡은 연결 수
 */
public record TraceSummary(
    int requirements,
    int approved,
    int criteria,
    int noVerify,
    int noCase,
    int noDesign,
    int staleRequirements,
    int staleLinks) {}
