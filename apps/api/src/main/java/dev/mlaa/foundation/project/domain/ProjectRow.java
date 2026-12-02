package dev.mlaa.foundation.project.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 프로젝트 한 줄.
 *
 * @param id 프로젝트
 * @param name 이름
 * @param type 유형(공공 · 제품 회사)
 * @param commonAreaId 공통 기능 영역(이 칸이 생기기 전에 만든 프로젝트는 빔)
 * @param version 버전
 * @param archived 보관했는가(읽기만)
 */
public record ProjectRow(
    UUID id,
    String name,
    @Nullable String type,
    int version,
    @Nullable UUID commonAreaId,
    boolean archived) {}
