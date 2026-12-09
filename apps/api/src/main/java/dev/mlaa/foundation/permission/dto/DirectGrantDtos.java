package dev.mlaa.foundation.permission.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 계정에 직접 켜는 권한 연산의 본문 형 */
public final class DirectGrantDtos {

  private DirectGrantDtos() {}

  /**
   * 직접 켜기.
   *
   * @param subjectId 받는 계정
   * @param actionId 켤 행위
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   * @param approvalId 같은 패스키 다시 확인의 승인
   */
  public record DirectGrantCreate(
      @JsonProperty("subject_id") @NotNull UUID subjectId,
      @JsonProperty("action_id") @NotBlank @Pattern(regexp = "^P-[A-Z0-9-]+$") String actionId,
      @JsonProperty("scope_kind") @NotBlank String scopeKind,
      @JsonProperty("scope_prj_id") @Nullable UUID projectId,
      @JsonProperty("approval_id") @NotNull UUID approvalId) {}

  /**
   * 직접 끄기.
   *
   * @param approvalId 같은 패스키 다시 확인의 승인
   */
  public record DirectGrantRevoke(@JsonProperty("approval_id") @NotNull UUID approvalId) {}

  /**
   * 켜거나 끈 직접 허용.
   *
   * @param id 직접 허용
   */
  public record DirectGranted(UUID id) {}
}
