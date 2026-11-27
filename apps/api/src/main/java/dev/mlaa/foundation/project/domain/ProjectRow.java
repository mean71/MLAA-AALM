package dev.mlaa.foundation.project.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 프로젝트 한 줄.
 *
 * @param id 프로젝트
 * @param name 이름
 * @param type 유형(공공 · 제품 회사)
 * @param version 버전
 */
public record ProjectRow(UUID id, String name, @Nullable String type, int version) {}
