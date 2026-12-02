// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 권한·환경 범위 */
@org.springframework.modulith.ApplicationModule(
    id = "permission",
    displayName = "권한·환경 범위",
    allowedDependencies = {
      "records :: api",
      "group :: api",
      "account :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.foundation.permission;
