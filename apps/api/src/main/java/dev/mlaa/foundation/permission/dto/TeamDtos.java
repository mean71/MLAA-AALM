package dev.mlaa.foundation.permission.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 팀 · 팀 소속 연산의 본문 형 */
public final class TeamDtos {

  private TeamDtos() {}

  /**
   * 팀 만들기 · 고치기 — 고칠 때 보내지 않은 상위 팀은 「상위 팀 없음」.
   *
   * @param name 팀 이름(조직 안에서 겹치지 않음)
   * @param parentId 상위 팀
   */
  public record TeamWrite(
      @NotBlank @Size(max = 100) String name, @JsonProperty("parent_id") @Nullable UUID parentId) {}

  /**
   * 팀에 넣을 구성원.
   *
   * @param memberId 구성원
   */
  public record MembershipCreate(@JsonProperty("member_id") @NotNull UUID memberId) {}

  /** 본문 칸이 없는 쓰기 — 빈 객체 */
  public record Empty() {}

  /**
   * 만들거나 바꾼 것의 ID.
   *
   * @param id ID
   */
  public record Changed(UUID id) {}

  /**
   * 팀 소속 한 줄.
   *
   * @param id 팀 소속
   * @param teamId 팀
   * @param teamName 팀 이름
   * @param memberId 구성원
   * @param memberName 구성원 이름
   * @param joinedAt 넣은 때
   * @param leftAt 뺀 때(비면 지금 소속)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Membership(
      UUID id,
      @JsonProperty("team_id") UUID teamId,
      @JsonProperty("team_name") String teamName,
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("member_name") String memberName,
      @JsonProperty("joined_at") OffsetDateTime joinedAt,
      @JsonProperty("left_at") @Nullable OffsetDateTime leftAt) {}

  /**
   * 팀 한 줄과 그 소속 줄.
   *
   * @param id 팀
   * @param name 팀 이름
   * @param parentId 상위 팀
   * @param archivedAt 보관 시각
   * @param memberships 팀 소속 줄
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record TeamItem(
      UUID id,
      String name,
      @JsonProperty("parent_id") @Nullable UUID parentId,
      @JsonProperty("archived_at") @Nullable OffsetDateTime archivedAt,
      List<Membership> memberships) {}

  /**
   * 팀 목록.
   *
   * @param items 이 쪽의 줄
   * @param total 전체 수
   * @param page 쪽 번호(1부터)
   * @param size 쪽 크기
   */
  public record TeamPage(List<TeamItem> items, int total, int page, int size) {}
}
