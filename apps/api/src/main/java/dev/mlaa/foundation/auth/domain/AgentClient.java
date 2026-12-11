package dev.mlaa.foundation.auth.domain;

import java.util.UUID;

/** 미리 등록한 에이전트 프로그램 */
public record AgentClient(UUID id, String name, String redirectPath) {}
