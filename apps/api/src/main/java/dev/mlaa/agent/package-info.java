// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 에이전트(공통 핵심) */
@org.springframework.modulith.ApplicationModule(
    id = "agent",
    displayName = "에이전트(공통 핵심)",
    // 다른 모듈의 이름 인터페이스는 그 모듈이 만들어질 때 더한다 — 지금 있는 것만 적는다
    allowedDependencies = {
      "audit :: toolcall",
      "records :: api",
      "records :: spi",
      "events :: api",
      "project :: api",
      "permission :: api",
      "planning :: api",
      "design :: api",
      "verification :: api",
      "budget :: api",
      "vcs :: api",
      "deploy :: api",
      "ops",
      "dashboard :: api",
      "docs :: api",
      "global :: common",
      "global :: port"
    })
package dev.mlaa.agent;
