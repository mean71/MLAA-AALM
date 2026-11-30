package dev.mlaa.foundation.records.api;

import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 기록 쓰기의 주체 · 범위 · 행위와 요청 열쇠.
 *
 * @param requestKey 요청 열쇠와 내용 지문 — 없으면 요청 기록을 건너뛴다(일괄 안의 건 · 요청 기록 대상이 아닌 연산)
 */
public record WriteCommand(
    CurrentAccount current,
    UUID projectId,
    String actionId,
    @Nullable UUID targetId,
    RequestLedgerPort.@Nullable Key requestKey) {}
