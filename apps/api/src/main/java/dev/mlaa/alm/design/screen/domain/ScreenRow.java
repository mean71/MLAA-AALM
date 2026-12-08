package dev.mlaa.alm.design.screen.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 화면 기록의 지금 버전 한 줄.
 *
 * @param id 화면 기록
 * @param no 기록 번호
 * @param title 제목
 * @param fieldValues 값 묶음(JSON 글)
 * @param designId 이 화면에 붙은 화면 설계서(휴지통 밖 · 번호 차례 첫째, 없으면 null)
 */
public record ScreenRow(
    UUID id, String no, @Nullable String title, String fieldValues, @Nullable UUID designId) {}
