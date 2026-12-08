// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 데이터 설계·스키마 변경(후보) */
@org.springframework.modulith.ApplicationModule(
    id = "design.data",
    displayName = "데이터 설계·스키마 변경(후보)",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.design.data;
