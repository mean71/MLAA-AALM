package dev.mlaa.alm.planning.work.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 다음 작업 한 줄.
 *
 * @param moscow 연결된 요구의 가장 높은 MoSCoW 우선순위(연결된 요구가 없으면 null)
 */
public record NextWorkRow(UUID id, int version, String name, @Nullable String moscow) {}
