// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 기획(요구·결정·계획·WBS) */
@org.springframework.modulith.ApplicationModule(
    id = "planning",
    displayName = "기획(요구·결정·계획·WBS)",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.planning;
