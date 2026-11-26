// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 알림 */
@org.springframework.modulith.ApplicationModule(
    id = "notification",
    displayName = "알림",
    allowedDependencies = {
      "records :: api",
      "events :: api",
      "events :: spi",
      "account :: api",
      "permission :: api"
    })
package dev.mlaa.foundation.notification;
