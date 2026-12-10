package dev.mlaa.foundation.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** 내 표시 이름 고치기(CMD-0019-55)의 입력과 결과 */
public final class MeRenameDtos {

  private MeRenameDtos() {}

  /**
   * 입력.
   *
   * @param memberName 새 표시 이름 — 앞뒤 공백은 서버가 지운다
   * @param memberVersion 화면이 본 구성원 버전
   */
  public record Request(
      @JsonProperty("member_name") @NotBlank @Size(max = 200) String memberName,
      @JsonProperty("mem_ver") @Min(1) int memberVersion) {}

  /**
   * 결과.
   *
   * @param memberId 구성원
   * @param memberName 고친 표시 이름
   * @param memberVersion 고친 뒤의 구성원 버전
   */
  public record Result(
      @JsonProperty("mem_id") UUID memberId,
      @JsonProperty("member_name") String memberName,
      @JsonProperty("mem_ver") int memberVersion) {}
}
