// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 요구·동인 */
@org.springframework.modulith.ApplicationModule(
    id = "planning.requirement",
    displayName = "요구·동인",
    allowedDependencies = {
      "planning :: api",
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.planning.requirement;
