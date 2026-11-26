// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 사건 표(발행 의도·전달·실시간) */
@org.springframework.modulith.ApplicationModule(
    id = "events",
    displayName = "사건 표(발행 의도·전달·실시간)",
    allowedDependencies = {"audit :: api"})
package dev.mlaa.foundation.events;
