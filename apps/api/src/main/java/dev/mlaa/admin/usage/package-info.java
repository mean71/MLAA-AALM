// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 요금제·자원 한도·사용 데이터 */
@org.springframework.modulith.ApplicationModule(
    id = "usage",
    displayName = "요금제·자원 한도·사용 데이터",
    allowedDependencies = {"records :: api", "group :: api", "project :: api", "permission :: api"})
package dev.mlaa.admin.usage;
