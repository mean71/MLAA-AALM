package dev.mlaa.foundation.records.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** 기록 연산의 본문 형 */
public final class RecordDtos {

  private RecordDtos() {}

  /**
   * 기록 만들기.
   *
   * @param id 화면이 정한 새 기록 ID(없으면 서버가 만든다)
   * @param kind 종류
   * @param title 제목
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   */
  public record RecordCreate(
      @Nullable UUID id,
      @NotBlank String kind,
      @Nullable @Size(max = 500) String title,
      @JsonProperty("field_values") @Nullable Map<String, Object> fieldValues,
      @Nullable @Size(max = 20000) String description) {

    public RecordCreate(
        @Nullable UUID id,
        String kind,
        @Nullable String title,
        @Nullable Map<String, Object> fieldValues) {
      this(id, kind, title, fieldValues, null);
    }
  }

  /**
   * 기록 고치기 — 새 버전을 만든다.
   *
   * @param baseVersion 화면이 본 버전(지금 버전과 다르면 저장하지 않는다)
   * @param title 제목
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordUpdate(
      @JsonProperty("base_version") @Min(1) int baseVersion,
      @Nullable @Size(max = 500) String title,
      @JsonProperty("field_values") @Nullable Map<String, Object> fieldValues,
      @Nullable JsonNode description,
      @JsonProperty("git_link") @Nullable JsonNode gitLink) {

    public RecordUpdate(
        int baseVersion, @Nullable String title, @Nullable Map<String, Object> fieldValues) {
      this(baseVersion, title, fieldValues, null, null);
    }
  }

  /**
   * 새 줄의 짝 — 화면이 붙인 임시 열쇠와 서버가 매긴 줄 ID.
   *
   * @param array 배열 이름
   * @param clientLineKey 화면의 임시 열쇠
   * @param lineId 줄 ID
   */
  public record LineKey(
      String array,
      @JsonProperty("client_line_key") String clientLineKey,
      @JsonProperty("line_id") int lineId) {}

  /**
   * 저장 결과.
   *
   * @param id 기록
   * @param version 새 버전
   * @param lineKeys 새 줄의 짝
   */
  public record Saved(UUID id, int version, @JsonProperty("line_keys") List<LineKey> lineKeys) {}

  /**
   * 기록 한 건(지금 버전).
   *
   * @param id 기록
   * @param kind 종류
   * @param no 번호
   * @param title 제목
   * @param version 지금 버전
   * @param approvedVersion 승인본 버전
   * @param state 상태(초안 · 승인 · 승인 뒤 고침 — 계산)
   * @param fieldValues 값 묶음(딸린 줄 배열 포함)
   * @param at 그 버전을 넣은 때
   * @param accountId 그 버전을 넣은 계정
   * @param lineCounts 딸린 줄의 수(배열 이름 → 수)
   * @param trashedAt 휴지통으로 옮긴 때(휴지통에 있을 때만)
   * @param trashedById 휴지통으로 옮긴 계정(휴지통에 있을 때만)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordView(
      UUID id,
      String kind,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @JsonProperty("record_version_at") OffsetDateTime at,
      @JsonProperty("acc_id") UUID accountId,
      @JsonProperty("line_counts") Map<String, Integer> lineCounts,
      @Nullable String description,
      @JsonProperty("git_link") @Nullable String gitLink,
      @JsonProperty("trashed_at") @Nullable OffsetDateTime trashedAt,
      @JsonProperty("trashed_by_id") @Nullable UUID trashedById) {
    @JsonProperty("aci_line_count")
    public @Nullable Integer aciLineCount() {
      return lineCounts.get("aci_lines");
    }
  }

  /**
   * 기록 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RecordPage(
      List<RecordView> items, int total, int page, int size, @Nullable Map<String, Integer> gaps) {
    public RecordPage(List<RecordView> items, int total, int page, int size) {
      this(items, total, page, size, null);
    }
  }

  /**
   * 버전 목록의 한 줄.
   *
   * @param ver 버전
   * @param accountId 넣은 계정
   * @param at 넣은 때
   * @param origin 들어온 길
   * @param proposalId 버전을 만든 변경 요청
   * @param importRunId 버전을 만든 가져오기 회차
   * @param approved 승인됐는가
   * @param archived 보관됐는가
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record VersionItem(
      int ver,
      @JsonProperty("acc_id") UUID accountId,
      @JsonProperty("record_version_at") OffsetDateTime at,
      String origin,
      @JsonProperty("proposal_id") @Nullable UUID proposalId,
      @JsonProperty("import_run_id") @Nullable UUID importRunId,
      boolean approved,
      boolean archived) {}

  /**
   * 버전 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record VersionPage(List<VersionItem> items, int total, int page, int size) {}

  /**
   * 두 판의 비교 — from → to. 달라진 칸마다 한 줄, 줄은 줄 ID로 짝지어 더함 · 지움 · 고침 · 옮김을 가른다.
   *
   * @param changes 달라진 것
   * @param fromVersion 비교한 앞 버전
   * @param toVersion 비교한 뒤 버전
   * @param approvedVersion 그 기록의 승인본 버전(없으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Comparison(
      List<Difference> changes,
      @JsonProperty("from_version") int fromVersion,
      @JsonProperty("to_version") int toVersion,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion) {}

  /**
   * 달라진 것 한 줄.
   *
   * @param path 칸 경로
   * @param kind 더함 · 지움 · 고침 · 옮김
   * @param oldValue 이전 값(더함이면 빔)
   * @param newValue 새 값(지움이면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Difference(
      DiffPath path,
      String kind,
      @JsonProperty("old") @Nullable Object oldValue,
      @JsonProperty("new") @Nullable Object newValue) {}

  /**
   * 칸 경로 — 머리의 칸 {field} · 줄의 칸 {field, array, line_id} · 줄 하나 {array, line_id}.
   *
   * @param field 속성 이름
   * @param array 줄 배열 이름
   * @param lineId 줄 ID
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record DiffPath(
      @Nullable String field,
      @Nullable String array,
      @JsonProperty("line_id") @Nullable Integer lineId) {}

  /**
   * 기능 영역 목록의 한 줄(평면 — 계층 없음).
   *
   * @param id 영역(요구사항 문서)
   * @param no 기록 번호
   * @param title 이름
   * @param version 지금 버전
   * @param state 초안 · 승인 · 폐기(계산)
   * @param approvedVersion 승인본 버전(없으면 빔)
   * @param fieldValues 칸 값
   * @param displayStatus 보이는 상태(저장 상태 + 그 판의 승인 사실)
   * @param common 프로젝트의 공통 기능 영역인가
   * @param requirementCount 이 영역에 직접 속한 요구 수
   * @param directAssignee 영역의 직접 담당 구성원(없으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record AreaItem(
      UUID id,
      String no,
      @Nullable String title,
      int version,
      String state,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @JsonProperty("display_status") String displayStatus,
      @JsonProperty("is_common") boolean common,
      @JsonProperty("requirement_count") @Nullable Integer requirementCount,
      @JsonProperty("direct_assignee") @Nullable UUID directAssignee) {}

  /**
   * 기능 영역 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽
   * @param size 쪽 크기
   */
  public record AreaPage(List<AreaItem> items, int total, int page, int size) {}

  /**
   * 요구 목록의 한 줄 — 기록 한 건에 계산 값 · 담당 · 상위 · 찾은 곳을 더한다.
   *
   * @param derived 계산 값(우선순위 req.moscow 등) — 계산하지 못한 칸은 빔
   * @param directAssignee 직접 담당 구성원(없으면 빔)
   * @param shownAssignee 보이는 담당(없으면 빔)
   * @param parentId 지금 상위 요구(없으면 빔)
   * @param matches 찾기(q)로 일치한 곳 — 찾기가 없으면 빔
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record RequirementItem(
      UUID id,
      String kind,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("approved_version") @Nullable Integer approvedVersion,
      String state,
      @JsonProperty("field_values") Map<String, Object> fieldValues,
      @JsonProperty("record_version_at") OffsetDateTime at,
      @JsonProperty("acc_id") UUID accountId,
      @JsonProperty("line_counts") Map<String, Integer> lineCounts,
      @Nullable String description,
      @JsonProperty("git_link") @Nullable String gitLink,
      Map<String, Object> derived,
      @JsonProperty("direct_assignee") @Nullable UUID directAssignee,
      @JsonProperty("shown_assignee") @Nullable ShownAssignee shownAssignee,
      @JsonProperty("parent_id") @Nullable UUID parentId,
      @Nullable List<Match> matches) {
    @JsonProperty("aci_line_count")
    public @Nullable Integer aciLineCount() {
      return lineCounts.get("aci_lines");
    }
  }

  /**
   * 보이는 담당(계산).
   *
   * @param memberId 담당 구성원
   * @param sourceRecordId 담당을 가져온 기록(자기 자신 또는 소속 기능 영역)
   * @param inherited 물려받음 표지
   */
  public record ShownAssignee(
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("source_record_id") UUID sourceRecordId,
      boolean inherited) {}

  /**
   * 찾기로 일치한 곳.
   *
   * @param field title · description · aci.text
   * @param lineId 줄이면 줄 ID
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Match(String field, @JsonProperty("line_id") @Nullable Integer lineId) {}

  /**
   * 요구 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   * @param gaps 빠진 것 셈
   */
  public record RequirementPage(
      List<RequirementItem> items, int total, int page, int size, Map<String, Integer> gaps) {}

  /**
   * 지우기 · 복원의 결과 — 바뀐 기록과 지금 버전(휴지통으로 옮기거나 꺼내면 버전은 그대로).
   *
   * @param id 기록
   * @param version 지금 버전
   */
  public record Moved(UUID id, int version) {}

  /**
   * 휴지통으로 옮기기 · 범위에서 빼기 · 복원의 본문.
   *
   * @param baseVersion 화면이 본 버전(지금 버전과 다르면 하지 않는다)
   */
  public record BaseVersion(@JsonProperty("base_version") @Min(1) int baseVersion) {}

  /**
   * 이 판으로 되돌리기.
   *
   * @param baseVersion 화면이 본 버전(지금 버전과 다르면 하지 않는다)
   * @param toVersion 되돌릴 버전 — 이 버전의 내용으로 새 버전을 쌓는다
   */
  public record RevertTo(
      @JsonProperty("base_version") @Min(1) int baseVersion,
      @JsonProperty("to_version") @Min(1) int toVersion) {}

  /**
   * 이 기록을 가리키는 기록 한 줄 — 추적 링크나 본문 인용.
   *
   * @param fromId 가리키는 기록
   * @param kind 그 기록의 종류
   * @param no 그 기록의 번호
   * @param title 그 기록의 제목(지금 버전)
   * @param traceLinkKind 추적 링크 종류(본문 인용이면 「본문 인용」)
   * @param field 인용이 든 칸(본문 인용일 때)
   * @param toVersion 추적 링크가 고정한 이 기록의 버전
   * @param toClause 추적 링크의 대상 조항
   * @param targetItem 인용 대상 줄
   * @param targetVersion 인용 대상 그때 버전
   * @param targetId 가리키는 기록에 이 기록이 원인인 재확인 대상이 있으면 그 기록
   * @param close 그 재확인 대상의 해결 유형(열려 있으면 빔)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Referrer(
      @JsonProperty("from_id") UUID fromId,
      String kind,
      String no,
      @Nullable String title,
      @JsonProperty("trace_link_kind") String traceLinkKind,
      @Nullable String field,
      @JsonProperty("to_ver") @Nullable Integer toVersion,
      @JsonProperty("to_clause") @Nullable String toClause,
      @JsonProperty("target_item") @Nullable String targetItem,
      @JsonProperty("target_ver") @Nullable Integer targetVersion,
      @JsonProperty("target_id") @Nullable UUID targetId,
      @Nullable String close) {}

  /**
   * 가리키는 기록 목록.
   *
   * @param items 줄
   * @param total 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ReferrerPage(List<Referrer> items, int total, int page, int size) {}
}
