// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 설계 결정·판단 */
@org.springframework.modulith.ApplicationModule(
    id = "planning.decision",
    displayName = "설계 결정·판단",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "approval :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.planning.decision;
