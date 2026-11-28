// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 로그인·세션·확인 수단·에이전트 연결 */
@org.springframework.modulith.ApplicationModule(
    id = "auth",
    displayName = "로그인·세션·확인 수단·에이전트 연결",
    allowedDependencies = {
      "audit :: api",
      "records :: api",
      "group :: api",
      "account :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.foundation.auth;
