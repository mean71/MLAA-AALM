package dev.mlaa.global.port;

import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 승인 전 영향 — 판을 승인본으로 만드는 승인이 낳을 재확인 대상(1단계)을 계산하고, 그 계산 줄 그대로 재확인 대상을 연다.
 *
 * <p>미리보기 · 승인 화면 열기 · 반영이 같은 계산 하나를 쓴다 — 미리보기에 보인 줄과 반영 뒤 생긴 재확인 대상이 다르면 결함이다. 구현은 변경 관리 모듈이 한다.
 */
public interface ImpactPreviewPort {

  /**
   * 1단계 줄 하나 — 대상의 옛 판을 가리키는 끊지 않은 링크(출발 기록 · 링크 종류 · 출발 줄 · 상대 줄 단위).
   *
   * @param causeId 가리킨 대상 기록(재확인의 원인)
   * @param causeVersion 대상의 새 판
   * @param fromId 영향 기록(링크의 출발)
   * @param fromVersion 영향 기록의 지금 판 — 보이기 · 재확인의 기대던 판(지문에 넣지 않는다)
   * @param kind 링크 종류
   * @param fromItem 출발 줄 ID(글)
   * @param toItem 상대 줄 ID(글)
   * @param alreadyOpen 같은 원인 · 영향 기록 · 종류 · 출발 줄의 열린 재확인이 이미 있어 새로 생기지 않음
   */
  record Row(
      UUID causeId,
      int causeVersion,
      UUID fromId,
      int fromVersion,
      String kind,
      @Nullable String fromItem,
      @Nullable String toItem,
      boolean alreadyOpen) {}

  /**
   * 계산 결과.
   *
   * @param fingerprint 생길 재확인 줄 + 대상 새 판의 지문(소문자 16진 64자)
   * @param effect 효과(재확인 생김 · 재확인 없음 · 반영할 수 없음의 까닭)
   * @param rows 1단계 줄(이미 열린 것 포함)
   * @param sameRequest 같은 요청의 다른 대상이 출발이라 뺀 줄 수 — 반영 때 새 판으로 다시 잇는다
   */
  record Plan(String fingerprint, String effect, List<Row> rows, int sameRequest) {}

  /** 변경 요청을 지금 반영하면 생길 1단계. 조직 맥락을 건 트랜잭션 안에서 부른다 */
  Plan planForChangeRequest(UUID changeRequestId);

  /** 기록의 그 판이 승인본이 되면 생길 1단계(직접 승인). 조직 맥락을 건 트랜잭션 안에서 부른다 */
  Plan planForRecord(UUID recordId, int version);

  /** 계획 줄 가운데 이미 열린 것이 아닌 줄로 재확인 대상을 연다 — 넣기 직전 같은 열린 재확인이 있으면 넣지 않는다 */
  void open(UUID organizationId, Plan plan);
}
