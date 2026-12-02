package dev.mlaa.reporting.docs.domain;

import java.util.UUID;

/**
 * 요구 줄에서 나가는 살아 있는 추적 링크 하나(상대가 요구일 때).
 *
 * @param fromId 출발 요구
 * @param kind 링크 종류
 * @param toId 상대 요구
 * @param toNo 상대 번호
 * @param toVersion 이을 때 고정한 상대 판
 * @param toLatest 상대의 지금 판
 * @param toApproved 고정한 상대 판이 승인본인가
 */
public record TraceRef(
    UUID fromId,
    String kind,
    UUID toId,
    String toNo,
    int toVersion,
    int toLatest,
    boolean toApproved) {

  /** 낡은 버전 참조 — 고정한 상대 판 &lt; 상대의 지금 판(기록의 추적 링크 목록과 같은 식) */
  public boolean stale() {
    return toVersion < toLatest;
  }
}
