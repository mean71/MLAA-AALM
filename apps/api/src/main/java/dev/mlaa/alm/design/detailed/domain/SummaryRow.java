package dev.mlaa.alm.design.detailed.domain;

/** 상세 설계 현황의 수 — 휴지통 밖 기록의 지금 버전에서 센다 */
public record SummaryRow(
    int programs,
    int programsWithoutLocation,
    int stateMachines,
    int sequences,
    int authzDesigns,
    int programsWithDuty,
    int programsWithInput,
    int programsWithLogic,
    int programsWithOutput,
    int programsWithException,
    int programsWithPerf,
    int programsTested) {}
