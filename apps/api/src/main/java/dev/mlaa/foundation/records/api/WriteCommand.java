package dev.mlaa.foundation.records.api;

import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 기록 쓰기의 주체·범위·행위와 요청 열쇠. 원장 저장 방식은 별도 포트가 맡는다. */
public record WriteCommand(
    CurrentAccount current,
    UUID projectId,
    String actionId,
    @Nullable UUID targetId,
    @Nullable String requestKey) {}
