// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** MLAA 운영자 입구 */
@org.springframework.modulith.ApplicationModule(
    id = "operator",
    displayName = "MLAA 운영자 입구",
    allowedDependencies = {
      "records :: api",
      "audit :: api",
      "group :: api",
      "account :: api",
      "auth :: api",
      "permission :: api",
      "vcs :: api",
      "usage :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.admin.operator;
