package dev.mlaa.foundation.audit.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 감사 보기의 응답 */
public final class AuditDtos {

  private AuditDtos() {}

  /**
   * 감사 기록 한 줄 — 누가 · 무엇을 · 언제 · 판정.
   *
   * @param id 감사 기록
   * @param accountId 누가(계정)
   * @param connectionId 에이전트 연결
   * @param actorName 그 계정의 구성원 이름(표시)
   * @param origin 출처
   * @param actionId 무엇을(행위)
   * @param targetKind 대상 종류
   * @param targetId 대상
   * @param fromVersion 어느 버전에서
   * @param toVersion 어느 버전으로
   * @param basis 근거
   * @param at 때
   * @param decision 판정 결과(허용 · 거부 · 버전 불일치)
   * @param reason 거부한 까닭
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      @JsonProperty("acc_id") @Nullable UUID accountId,
      @JsonProperty("conn_id") @Nullable UUID connectionId,
      @JsonProperty("actor_name") @Nullable String actorName,
      String origin,
      @JsonProperty("action_id") String actionId,
      @JsonProperty("target_kind") @Nullable String targetKind,
      @JsonProperty("target_id") @Nullable UUID targetId,
      @JsonProperty("from_ver") @Nullable Integer fromVersion,
      @JsonProperty("to_ver") @Nullable Integer toVersion,
      @Nullable String basis,
      OffsetDateTime at,
      String decision,
      @Nullable String reason) {}

  /**
   * 감사 기록 목록.
   *
   * @param items 줄(새것부터)
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}
}
