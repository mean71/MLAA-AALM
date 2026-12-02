package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** 내 패스키 — 로그인한 본인이 자기 계정의 패스키를 보고 더하고 지운다. */
public final class MyPasskeyDtos {

  private MyPasskeyDtos() {}

  /**
   * 패스키 한 줄(지운 것도 「바뀐 일」에 보이게 함께 준다).
   *
   * @param id 확인 수단
   * @param kind 확인 수단 종류(지금은 패스키 하나)
   * @param label 사람이 붙인 기기 이름
   * @param synced 여러 기기에 동기화되는 패스키인가(기기가 등록 때 알린 값)
   * @param addedAt 등록한 때
   * @param lastUsed 마지막으로 쓴 때(로그인 · 다시 확인)
   * @param removedAt 지운 때 — 지우지 않았으면 없음
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      UUID id,
      String kind,
      @Nullable String label,
      boolean synced,
      @JsonProperty("added_at") OffsetDateTime addedAt,
      @JsonProperty("last_used") @Nullable OffsetDateTime lastUsed,
      @JsonProperty("removed_at") @Nullable OffsetDateTime removedAt) {}

  /**
   * 내 패스키 목록 — 한 계정의 패스키는 몇 개뿐이라 쪽을 나누지 않는다.
   *
   * @param items 지우지 않은 것 먼저(등록한 차례), 지운 것은 뒤에
   */
  public record Page(List<Item> items) {}

  /**
   * 패스키 더하기의 끝.
   *
   * @param ceremonyId 시작 때 받은 의식 번호
   * @param credential 브라우저가 만든 등록 결과 그대로
   * @param approvalId 이미 등록된 패스키로 다시 확인한 승인
   * @param deviceLabel 기기 이름(선택)
   */
  public record AddRequest(
      @JsonProperty("ceremony_id") @NotBlank @Size(max = 200) String ceremonyId,
      @NotNull JsonNode credential,
      @JsonProperty("approval_id") @NotNull UUID approvalId,
      @JsonProperty("device_label") @Nullable @Size(max = 200) String deviceLabel) {}

  /**
   * 더한 패스키.
   *
   * @param authenticatorId 확인 수단
   */
  public record Added(@JsonProperty("authenticator_id") UUID authenticatorId) {}

  /**
   * 패스키 지우기.
   *
   * @param approvalId 이미 등록된 패스키로 다시 확인한 승인
   */
  public record RemoveRequest(@JsonProperty("approval_id") @NotNull UUID approvalId) {}

  /**
   * 지운 패스키.
   *
   * @param id 확인 수단
   */
  public record Removed(UUID id) {}
}
