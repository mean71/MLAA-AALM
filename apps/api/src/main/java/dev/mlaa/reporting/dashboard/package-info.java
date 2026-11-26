// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 현황판·할 일 */
@org.springframework.modulith.ApplicationModule(
    id = "dashboard",
    displayName = "현황판·할 일",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "events :: api",
      "events :: spi",
      "project :: api",
      "permission :: api",
      "approval :: api",
      "planning :: api",
      "budget :: api",
      "vcs :: api",
      "deploy :: api",
      "ops"
    })
package dev.mlaa.reporting.dashboard;
