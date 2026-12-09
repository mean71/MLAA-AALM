// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 문서 출력·조회 페이지·그림 보기 */
@org.springframework.modulith.ApplicationModule(
    id = "docs",
    displayName = "문서 출력·조회 페이지·그림 보기",
    allowedDependencies = {
      "audit :: api",
      "records :: api",
      "records :: spi",
      "project :: api",
      "permission :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.reporting.docs;
