// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 공유 기준·변경 제안·영향·연관 */
@org.springframework.modulith.ApplicationModule(
    id = "changerequest",
    displayName = "공유 기준·변경 제안·영향·연관",
    allowedDependencies = {
      "records :: api",
      "records :: spi",
      "events :: api",
      "audit :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.foundation.changerequest;
