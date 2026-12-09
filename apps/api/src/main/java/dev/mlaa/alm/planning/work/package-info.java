// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 계획·WBS·담당 */
@org.springframework.modulith.ApplicationModule(
    id = "planning.work",
    displayName = "계획·WBS·담당",
    allowedDependencies = {
      "planning :: api",
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.planning.work;
