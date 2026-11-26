// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 전역(횡단 관심사 — 값 타입·이유 코드·포트·설정·오류 응답·보안·웹 공통·관측) */
@org.springframework.modulith.ApplicationModule(
    id = "global",
    displayName = "전역(횡단 관심사 — 값 타입·이유 코드·포트·설정·오류 응답·보안·웹 공통·관측)",
    allowedDependencies = {})
package dev.mlaa.global;
