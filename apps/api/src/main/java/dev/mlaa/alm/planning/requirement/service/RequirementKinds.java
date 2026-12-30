package dev.mlaa.alm.planning.requirement.service;

/** 요구 모듈이 맡는 기록 종류의 이름과 칸 키 — 종류 정의 파일(kinds/planning)과 같은 글 */
final class RequirementKinds {

  /** 기능 영역(요구사항 문서) */
  static final String AREA = "요구사항 문서";

  /** 요구 */
  static final String REQUIREMENT = "요구";

  /** 기능 영역의 상태 칸 */
  static final String AREA_STATUS = "rg.status";

  /** 범위에서 뺀 상태 값 */
  static final String DISCARDED = "폐기";

  private RequirementKinds() {}
}
