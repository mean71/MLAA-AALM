// 패키지 자리 — 설계 데이터(모듈 표)의 설계 산출물 묶음 아래 자리. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 화면 설계 — 화면 설계서를 그리는 데 쓰는 값을 모아 읽는다(그림은 화면이 계산하고 저장하지 않음) */
@org.springframework.modulith.ApplicationModule(
    id = "design.screen",
    displayName = "화면 설계",
    allowedDependencies = {
      "records :: api",
      "permission :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.alm.design.screen;
