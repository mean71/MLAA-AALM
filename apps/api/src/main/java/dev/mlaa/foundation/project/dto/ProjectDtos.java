package dev.mlaa.foundation.project.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 프로젝트 연산의 본문 형 */
public final class ProjectDtos {

  private ProjectDtos() {}

  /**
   * 프로젝트 만들기.
   *
   * @param name 이름
   * @param type 유형
   */
  public record ProjectCreate(@NotBlank @Size(max = 200) String name, @Nullable String type) {}

  /**
   * 만든 것.
   *
   * @param id ID
   * @param version 버전
   * @param commonAreaId 함께 만든 공통 기능 영역
   */
  public record Created(
      UUID id, int version, @JsonProperty("common_area_id") @Nullable UUID commonAreaId) {}

  /**
   * 프로젝트 목록의 한 줄.
   *
   * @param id 프로젝트
   * @param name 이름
   * @param type 유형
   * @param commonAreaId 공통 기능 영역(옛 프로젝트는 빔)
   * @param archived 보관했는가 — 보관한 프로젝트는 읽기만 된다
   * @param version 프로젝트 버전 — 설정을 바꿀 때 본 버전으로 돌려보낸다
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ProjectItem(
      UUID id,
      String name,
      @Nullable String type,
      @JsonProperty("common_area_id") @Nullable UUID commonAreaId,
      boolean archived,
      int version) {}

  /**
   * 프로젝트 설정 바꾸기 — 보관 · 보관 풀기 · 이름 · 유형. 보낸 칸만 바꾼다.
   *
   * @param archived 보관 상태(참 = 보관, 거짓 = 보관 풀기)
   * @param name 새 이름
   * @param version 내가 본 프로젝트 버전
   * @param type 새 유형
   */
  public record ProjectUpdate(
      @Nullable Boolean archived,
      @Nullable @Size(max = 200) String name,
      @JsonProperty("ver") @Nullable Integer version,
      @Nullable String type) {}

  /**
   * 바뀐 프로젝트.
   *
   * @param id 프로젝트
   * @param version 새 버전
   */
  public record Updated(UUID id, int version) {}

  /**
   * 프로젝트 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ProjectPage(List<ProjectItem> items, int total, int page, int size) {}

  /**
   * 프로젝트를 볼 수 있는 사람 한 줄.
   *
   * @param id 계정
   * @param kind 계정 종류
   * @param memberName 구성원 이름
   * @param memberId 구성원
   * @param roleId 역할
   * @param projectId 프로젝트 범위의 할당이면 그 프로젝트
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record MemberItem(
      UUID id,
      String kind,
      @JsonProperty("member_name") @Nullable String memberName,
      @JsonProperty("mem_id") @Nullable UUID memberId,
      @JsonProperty("role_id") UUID roleId,
      @JsonProperty("scope_prj_id") @Nullable UUID projectId) {}

  /**
   * 프로젝트 구성원 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record MemberPage(List<MemberItem> items, int total, int page, int size) {}
}
