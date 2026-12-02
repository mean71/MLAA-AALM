// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 일반 기록 엔진 */
@org.springframework.modulith.ApplicationModule(
    id = "records",
    displayName = "일반 기록 엔진",
    allowedDependencies = {"audit :: api", "events :: api", "global :: common", "global :: port"})
package dev.mlaa.foundation.records;
