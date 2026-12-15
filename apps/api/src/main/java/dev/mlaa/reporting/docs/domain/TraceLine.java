package dev.mlaa.reporting.docs.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 요구사항 추적표의 요구 줄 — 요구 하나의 지금 버전과 미추적 항목 판정.
 *
 * @param id 요구
 * @param no 요구 번호
 * @param version 지금 버전
 * @param approvedVersion 승인본 버전(없으면 빔)
 * @param title 제목
 * @param status 저장된 요구 상태(후보 · 보류 · 폐기 — 승인은 저장하지 않고 {@link #display()}가 계산한다)
 * @param areaId 기능 영역(살아 있는 요구사항 문서를 가리킬 때만 — 아니면 빔)
 * @param moscow 요구 중요도(요구 목록과 같은 계산 — 수용 기준 줄의 가장 높은 중요도)
 * @param criteria 수용 기준 줄 수(줄 종류 「수용 기준」)
 * @param verify 검증 방법마다 줄 수(「시험 2 · 검토 1」 꼴, 없으면 빔)
 * @param noVerify 검증 방법 없음
 * @param noCase 시험 케이스 없음
 * @param noDesign 받은 설계 없음
 * @param staleLinks 낡은 연결 수 — 나가는 살아 있는 링크 전부(상대 종류와 무관, 요약의 셈과 같은 식)
 */
public record TraceLine(
    UUID id,
    String no,
    int version,
    @Nullable Integer approvedVersion,
    @Nullable String title,
    @Nullable String status,
    @Nullable UUID areaId,
    @Nullable String moscow,
    int criteria,
    @Nullable String verify,
    boolean noVerify,
    boolean noCase,
    boolean noDesign,
    int staleLinks) {

  /** 지금 버전이 승인본인가 */
  public boolean approved() {
    return approvedVersion != null && approvedVersion == version;
  }

  /** 보이는 요구 상태 — 요구 목록 · 상세 · 정의서와 같은 식({@link RequirementState}) */
  public String display() {
    return RequirementState.display(status, approved());
  }
}
