// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 사람 승인·확신·대기·안전 정지 */
@org.springframework.modulith.ApplicationModule(
    id = "approval",
    displayName = "사람 승인·확신·대기·안전 정지",
    allowedDependencies = {
      "records :: api",
      "account :: api",
      "auth :: api",
      "permission :: api",
      "notification :: api",
      "notification :: spi",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.foundation.approval;
