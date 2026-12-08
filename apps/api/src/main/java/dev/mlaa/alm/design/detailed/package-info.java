// 패키지 자리 — 설계 데이터(모듈 표)의 설계 산출물 묶음 아래 자리. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 상세 설계 — 상세 설계 현황과 권한 설계 기록의 역할 × 행위 행렬을 기록에서 계산해 읽는다(저장하지 않음) */
@org.springframework.modulith.ApplicationModule(
    id = "design.detailed",
    displayName = "상세 설계",
    allowedDependencies = {"records :: spi", "audit :: api", "global :: common", "global :: port"})
package dev.mlaa.alm.design.detailed;
