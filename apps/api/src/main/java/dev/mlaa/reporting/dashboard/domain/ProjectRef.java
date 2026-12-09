package dev.mlaa.reporting.dashboard.domain;

import java.util.UUID;

/**
 * 볼 수 있는 프로젝트 하나.
 *
 * @param id 프로젝트
 * @param name 이름
 * @param archived 보관했는가
 */
public record ProjectRef(UUID id, String name, boolean archived) {}
