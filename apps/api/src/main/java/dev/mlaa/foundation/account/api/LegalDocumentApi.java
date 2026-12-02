package dev.mlaa.foundation.account.api;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * 고지 문서의 새 버전 게시 — 서비스 관리 화면이 부른다. 게시한 버전은 고치거나 지우지 않고, 바꿀 때는 다음 버전을 게시한다.
 *
 * <p>부르는 쪽의 트랜잭션 안에서 돈다. 권한 판정 · 승인 소비 · 조직 밖 사건은 부르는 쪽이 같은 트랜잭션에서 한다.
 */
public interface LegalDocumentApi {

  /**
   * 게시한 버전.
   *
   * @param kind 문서 종류
   * @param version 새 버전
   * @param effectiveAt 시행 시각
   * @param postedAt 게시 시각
   * @param adverse 이용자에게 불리한 변경
   */
  record Published(
      String kind,
      int version,
      OffsetDateTime effectiveAt,
      OffsetDateTime postedAt,
      boolean adverse) {}

  /**
   * 새 버전을 게시한다. 시행일이 오늘(서비스 날짜 — 한국 시각)이면 게시 시각부터, 뒷날이면 그날 0시부터 시행한다. 이용약관 · 개인정보 처리방침에 시행 중인 버전이
   * 있고 가입자가 있으면 시행일은 게시일부터 7일(불리한 변경은 30일) 뒤 이후여야 한다. 지난날이거나 앞 버전의 시행 시각보다 이르면 거부한다(422).
   *
   * @param kind 문서 종류(이용약관 · 개인정보 처리방침 · 운영 고지)
   * @param body 전문
   * @param effectiveDate 시행일
   * @param summary 바뀐 요지
   * @param adverse 이용자에게 불리한 변경 — 안내 기간을 가른다
   */
  Published publish(
      String kind, String body, LocalDate effectiveDate, String summary, boolean adverse);
}
