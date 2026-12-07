// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 설계 계약·산출물(데이터 설계 포함) */
@org.springframework.modulith.ApplicationModule(
    id = "design",
    displayName = "설계 계약·산출물(데이터 설계 포함)",
    allowedDependencies = {
      "records :: api",
      "files :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "approval :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.design;
