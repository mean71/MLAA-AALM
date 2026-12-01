package dev.mlaa.foundation.changerequest.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 영향 미리보기에 보일 기록 한 줄(지금 판 기준).
 *
 * @param id 기록
 * @param kind 종류
 * @param no 번호
 * @param title 지금 판 제목
 * @param latest 지금 판
 * @param archived 지금 판이 보관인가
 * @param areaId 소속 기능 영역(req.group) — 보이는 담당을 물려받을 곳
 */
public record RecordBrief(
    UUID id,
    String kind,
    String no,
    @Nullable String title,
    int latest,
    boolean archived,
    @Nullable String areaId) {}
