package dev.mlaa.admin.operator.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 제품 안 문제 보고 — 보내기와 서비스 관리 접수 목록의 본문 형 */
public final class ProblemReportDtos {

  private ProblemReportDtos() {}

  /**
   * 문제 보고 보내기.
   *
   * @param requestId 요청 번호 — 보고 ID가 된다. 같은 번호로 다시 보내면 처음 것과 같은 답
   * @param kind 종류 — 일반 문의(문제 보고) · 개선 의견. 없으면 일반 문의
   * @param title 제목
   * @param body 내용
   * @param page 보던 화면의 주소(경로와 물음표 뒤 — # 뒤는 싣지 않는다)
   * @param webVersion 화면 버전
   * @param region 지역(브라우저의 언어 · 지역 값)
   */
  public record ReportSubmit(
      @JsonProperty("request_id") @NotNull UUID requestId,
      @Nullable String kind,
      @NotBlank @Size(max = 500) String title,
      @NotBlank @Size(max = 20000) String body,
      @Nullable @Size(max = 500) String page,
      @JsonProperty("web_version") @Nullable @Size(max = 100) String webVersion,
      @Nullable @Size(max = 100) String region) {}

  /**
   * 보낸 문제 보고.
   *
   * @param id 보고 ID
   * @param status 처리 상태 — 접수됨
   * @param sentAt 보낸 시각
   */
  public record ReportSubmitted(
      UUID id, String status, @JsonProperty("sent_at") OffsetDateTime sentAt) {}

  /**
   * 접수 목록의 문제 보고 한 줄 — 보낸 글과 버전 정보뿐이다(조직의 것은 없다).
   *
   * @param id 보고 ID
   * @param kind 종류 — 일반 문의(문제 보고) · 개선 의견
   * @param title 제목
   * @param body 내용(보낸 전송본 그대로)
   * @param status 접수됨 · 확인 중 · 답함 · 닫힘
   * @param sentAt 작성 시각
   * @param reporterName 보낸 사람의 표시 이름
   * @param serviceVersion 서비스 버전
   * @param webVersion 화면 버전
   * @param browser 브라우저
   * @param region 지역
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record ReportItem(
      UUID id,
      String kind,
      @Nullable String title,
      @Nullable String body,
      String status,
      @JsonProperty("sent_at") OffsetDateTime sentAt,
      @JsonProperty("reporter_name") @Nullable String reporterName,
      @JsonProperty("service_version") String serviceVersion,
      @JsonProperty("web_version") @Nullable String webVersion,
      @Nullable String browser,
      @Nullable String region) {}

  /**
   * 처리 상태 하나의 보고 수.
   *
   * @param status 처리 상태
   * @param total 그 상태의 보고 수
   */
  public record StatusCount(String status, long total) {}

  /**
   * 접수 목록 한 쪽.
   *
   * @param items 이 쪽의 보고
   * @param total 조건에 맞는 전체 수
   * @param page 쪽 번호
   * @param size 한 쪽의 줄 수
   * @param counts 처리 상태마다 보고 수(조건과 상관없이 네 상태 모두)
   */
  public record ReportPage(
      List<ReportItem> items, long total, int page, int size, List<StatusCount> counts) {}

  /**
   * 처리 상태 바꾸기 — 여러 건을 한 번에.
   *
   * @param ids 바꿀 보고
   * @param status 바꿀 상태
   */
  public record StatusChange(
      @NotEmpty @Size(max = 100) List<@NotNull UUID> ids, @NotBlank String status) {}

  /**
   * 처리 상태를 바꾼 결과.
   *
   * @param status 바꾼 상태
   * @param changed 바뀐 보고
   * @param unchanged 바뀌지 않은 수(이미 그 상태이거나 없는 보고)
   * @param changedAt 바꾼 시각
   */
  public record StatusChanged(
      String status,
      List<UUID> changed,
      int unchanged,
      @JsonProperty("changed_at") OffsetDateTime changedAt) {}
}
