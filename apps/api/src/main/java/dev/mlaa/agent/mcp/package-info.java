// 패키지 자리 — 설계 데이터(모듈 표)에서 옮김. 경계를 바꿀 때는 설계 데이터를 먼저 고친다
/** 원격 MCP 입구(들어오는 어댑터) */
@org.springframework.modulith.ApplicationModule(
    id = "agent.mcp",
    displayName = "원격 MCP 입구(들어오는 어댑터)",
    allowedDependencies = {
      "audit :: toolcall",
      "records :: api",
      "records :: spi",
      "changerequest :: api",
      "events :: api",
      "events :: spi",
      "project :: api",
      "auth :: token",
      "permission :: api",
      "planning :: api",
      "design :: api",
      "verification :: api",
      "budget :: api",
      "vcs :: api",
      "deploy :: api",
      "ops",
      "dashboard :: api",
      "docs :: api"
    })
package dev.mlaa.agent.mcp;
