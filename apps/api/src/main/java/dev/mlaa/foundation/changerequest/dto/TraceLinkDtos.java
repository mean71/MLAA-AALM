package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 추적 링크의 요청과 응답 */
public final class TraceLinkDtos {

  private TraceLinkDtos() {}

  /**
   * 잇기 또는 끊기 — 계약이 한 연산에 둘을 담았다. 상대 기록(to_id)이 있으면 잇기, 없고 추적 링크 ID만 있으면 끊기다.
   *
   * @param id 끊을 추적 링크(끊을 때)
   * @param fromId 출발 기록(이을 때)
   * @param toId 상대 기록(이을 때)
   * @param kind 링크 종류(이을 때)
   * @param toClause 대상 조항
   * @param reason 링크 이유
   */
  public record Write(
      @Nullable UUID id,
      @JsonProperty("from_id") @Nullable UUID fromId,
      @JsonProperty("to_id") @Nullable UUID toId,
      @Nullable @Size(max = 100) String kind,
      @JsonProperty("to_clause") @Nullable @Size(max = 500) String toClause,
      @Nullable @Size(max = 20000) String reason) {}

  /**
   * 바뀐 추적 링크.
   *
   * @param id 추적 링크
   */
  public record Changed(UUID id) {}

  /**
   * 기록의 추적 링크 한 줄 — 그 기록에서 본 상대.
   *
   * @param id 추적 링크
   * @param direction 나가는 연결(이 기록이 출발) · 들어오는 연결(이 기록이 상대)
   * @param fromId 출발 기록
   * @param toId 상대 기록
   * @param toVersion 이을 때의 상대 버전
   * @param kind 링크 종류
   * @param stale 낡은 버전 참조인가(상대가 그 뒤에 새 버전이 됐다)
   * @param archivedReference 보관된 기록 참조인가
   * @param fromField 칸이 가리켜서 생긴 연결이면 그 칸(사람이 끊지 못한다)
   * @param endedAt 끊은 때
   * @param recordId 이 기록에서 본 상대 기록
   * @param recordKind 그 기록의 종류
   * @param recordNo 그 기록의 번호
   * @param recordTitle 그 기록의 지금 제목
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      String direction,
      @JsonProperty("from_id") UUID fromId,
      @JsonProperty("to_id") UUID toId,
      @JsonProperty("to_ver") int toVersion,
      String kind,
      boolean stale,
      @JsonProperty("archref") boolean archivedReference,
      @JsonProperty("from_field") @Nullable String fromField,
      @JsonProperty("ended_at") @Nullable OffsetDateTime endedAt,
      @JsonProperty("record_id") UUID recordId,
      @JsonProperty("record_kind") String recordKind,
      @JsonProperty("record_no") String recordNo,
      @JsonProperty("record_title") @Nullable String recordTitle) {}

  /**
   * 추적 링크 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record Page(List<Item> items, int total, int page, int size) {}
}
