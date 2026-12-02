// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 계정·구성원 */
@org.springframework.modulith.ApplicationModule(
    id = "account",
    displayName = "계정·구성원",
    allowedDependencies = {
      "audit :: api",
      "records :: api",
      "files :: api",
      "group :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.foundation.account;
