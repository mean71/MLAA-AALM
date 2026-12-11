// 패키지 자리 — 설계 데이터(모듈 표)의 설계 산출물 묶음 아래 자리. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 아키텍처 설계 — 요소 · 관계 · 드라이버 기록에서 뷰와 드라이버를 계산해 읽는다(그림은 저장하지 않음) */
@org.springframework.modulith.ApplicationModule(
    id = "design.architecture",
    displayName = "아키텍처 설계",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "permission :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.design.architecture;
