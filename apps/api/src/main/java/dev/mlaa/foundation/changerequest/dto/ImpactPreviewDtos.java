package dev.mlaa.foundation.changerequest.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 승인 전 영향 미리보기 조회의 본문 형 */
public final class ImpactPreviewDtos {

  private ImpactPreviewDtos() {}

  /**
   * 미리보기.
   *
   * @param fingerprint 생길 재확인 줄 + 대상 새 판의 지문 — 승인 화면 열기에 그대로 싣는다
   * @param computedAt 계산한 때
   * @param effect 효과
   * @param targets 대상
   * @param first 1단계 수
   * @param later 그 뒤 후보
   * @param items 1단계 줄 한 쪽
   * @param total 1단계 줄 전체 수
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record Preview(
      String fingerprint,
      @JsonProperty("computed_at") OffsetDateTime computedAt,
      String effect,
      List<Target> targets,
      First first,
      Later later,
      List<Item> items,
      int total,
      int page,
      int size) {}

  /**
   * 대상 한 줄.
   *
   * @param recordId 대상 기록
   * @param kind 종류
   * @param no 번호
   * @param title 지금 판 제목
   * @param seenVersion 제안이 본 판
   * @param version 지금 판
   * @param newVersion 반영하면 생길 판(본 판 + 1)
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Target(
      @JsonProperty("record_id") UUID recordId,
      String kind,
      String no,
      @Nullable String title,
      @JsonProperty("seen_version") int seenVersion,
      int version,
      @JsonProperty("new_version") int newVersion) {}

  /**
   * 1단계 수.
   *
   * @param rows 반영 뒤 생길 재확인 대상 줄 수
   * @param records 생길 줄의 서로 다른 영향 기록 수
   * @param alreadyOpen 같은 열린 재확인이 있어 새로 생기지 않는 줄
   * @param sameRequest 같은 요청의 다른 대상이 출발인 줄 — 반영 때 새 판으로 다시 잇는다
   */
  public record First(
      int rows,
      int records,
      @JsonProperty("already_open") int alreadyOpen,
      @JsonProperty("same_request") int sameRequest) {}

  /**
   * 그 뒤 후보.
   *
   * @param records 후보 기록 수
   * @param byDepth 깊이별 수
   * @param maxDepth 깊이 상한
   * @param cutOff 상한 너머에 더 있음
   */
  public record Later(
      int records,
      @JsonProperty("by_depth") List<Depth> byDepth,
      @JsonProperty("max_depth") int maxDepth,
      @JsonProperty("cut_off") boolean cutOff) {}

  /**
   * 깊이 하나.
   *
   * @param depth 깊이(2부터)
   * @param records 기록 수
   */
  public record Depth(int depth, int records) {}

  /**
   * 1단계 줄 하나.
   *
   * @param causeId 가리킨 대상 기록
   * @param causeVersion 대상의 새 판
   * @param recordId 영향 기록
   * @param kind 영향 기록 종류
   * @param no 영향 기록 번호
   * @param title 영향 기록 제목
   * @param version 영향 기록의 지금 판(보이기용 — 지문에 없음)
   * @param viaKind 링크 종류
   * @param viaField 칸 참조면 칸 키
   * @param viaVersion 링크가 가리킨 대상의 옛 판
   * @param fromItem 출발 줄
   * @param toItem 상대 줄
   * @param assignee 영향 기록의 보이는 담당
   * @param state 생김 · 이미 열림
   * @param archived 영향 기록이 보관인가
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Item(
      @JsonProperty("cause_id") UUID causeId,
      @JsonProperty("cause_version") int causeVersion,
      @JsonProperty("record_id") UUID recordId,
      String kind,
      String no,
      @Nullable String title,
      int version,
      @JsonProperty("via_kind") String viaKind,
      @JsonProperty("via_field") @Nullable String viaField,
      @JsonProperty("via_version") int viaVersion,
      @JsonProperty("from_item") @Nullable String fromItem,
      @JsonProperty("to_item") @Nullable String toItem,
      @Nullable Assignee assignee,
      String state,
      boolean archived) {}

  /**
   * 보이는 담당(계산).
   *
   * @param memberId 담당 구성원
   * @param sourceRecordId 담당을 가져온 기록
   * @param inherited 물려받음 표지
   */
  public record Assignee(
      @JsonProperty("member_id") UUID memberId,
      @JsonProperty("source_record_id") UUID sourceRecordId,
      boolean inherited) {}
}
