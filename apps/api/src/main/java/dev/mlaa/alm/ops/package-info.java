// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 운영(감시·경보·사고·사후 검토·런북) */
@org.springframework.modulith.ApplicationModule(
    id = "ops",
    displayName = "운영(감시·경보·사고·사후 검토·런북)",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "approval :: api",
      "deploy :: api",
      "design :: api",
      "design :: spi"
    })
package dev.mlaa.alm.ops;
