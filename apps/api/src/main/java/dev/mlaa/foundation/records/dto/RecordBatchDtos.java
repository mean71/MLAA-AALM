package dev.mlaa.foundation.records.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.global.common.MlaaException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** 여러 기록 한 처리(계약: post_projects_project_id_records_batch)의 요청 · 응답 */
public final class RecordBatchDtos {

  private RecordBatchDtos() {}

  /** 한 요청의 최대 건수 — 계약의 maxItems */
  public static final int MAX_ITEMS = 500;

  /**
   * 요청.
   *
   * @param mode 「전부 아니면 없음」 · 「되는 것만」
   * @param items 건들
   */
  public record BatchRequest(
      @NotBlank String mode, @NotNull @Size(min = 1, max = MAX_ITEMS) List<@Valid Item> items) {}

  /**
   * 건 하나.
   *
   * @param op 만들기 · 고치기 · 범위에서 빼기 · 휴지통으로
   * @param reason 빼기 · 휴지통의 이유
   * @param clientKey 요청 안의 열쇠(응답과 짝짓기만)
   * @param recordId 기록(만들기면 화면이 정한 ID, 고치기면 그 기록)
   * @param kind 만들 때의 종류
   * @param baseVersion 고치기의 본 버전
   * @param title 제목
   * @param fieldValues 값 묶음
   * @param description 설명(고치기에서 생략 = 그대로, null = 비움)
   * @param gitLink Git 링크(고치기에서 생략 = 그대로, null = 비움)
   * @param warnAck 경고 확인
   */
  public record Item(
      @NotBlank String op,
      @Nullable @Size(max = 20000) String reason,
      @JsonProperty("client_key") @NotBlank @Size(max = 100) String clientKey,
      @JsonProperty("record_id") @Nullable UUID recordId,
      @Nullable String kind,
      @JsonProperty("base_version") @Nullable @Min(1) Integer baseVersion,
      @Nullable @Size(max = 500) String title,
      @JsonProperty("field_values") @Nullable Map<String, Object> fieldValues,
      @Nullable JsonNode description,
      @JsonProperty("git_link") @Nullable JsonNode gitLink,
      @JsonProperty("warn_ack") @Nullable Boolean warnAck) {}

  /**
   * 건마다 결과.
   *
   * @param clientKey 요청의 열쇠
   * @param recordId 기록
   * @param version 새 버전
   * @param status 저장됨 · 거부
   * @param lineKeys 새 줄의 짝
   * @param problem 거부 까닭
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Result(
      @JsonProperty("client_key") String clientKey,
      @JsonProperty("record_id") @Nullable UUID recordId,
      @Nullable Integer version,
      String status,
      @JsonProperty("line_keys") @Nullable List<LineKey> lineKeys,
      @Nullable Problem problem) {}

  /**
   * 건의 거부 까닭 — 문제 응답(RFC 9457)과 같은 모양.
   *
   * @param type 유형
   * @param title 제목
   * @param status HTTP 상태
   * @param detail 설명
   * @param code 이유 코드
   * @param errors 칸별 오류(경로는 건 안의 경로)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Problem(
      URI type,
      String title,
      int status,
      @Nullable String detail,
      String code,
      @Nullable List<MlaaException.FieldIssue> errors) {

    public static Problem of(MlaaException e) {
      return new Problem(
          e.errorCode().uri(),
          e.errorCode().title(),
          e.errorCode().status().value(),
          e.detail(),
          e.errorCode().code(),
          e.errors().isEmpty() ? null : e.errors());
    }
  }

  /**
   * 응답.
   *
   * @param results 건마다 결과(요청의 차례)
   */
  public record BatchResult(List<Result> results) {}
}
