package dev.mlaa.foundation.audit.api;

/** 거부 감사의 까닭 — audit_log.reason의 DB 허용 값만 둔다. 맞는 값이 없으면 까닭 없이(null) 남긴다. */
public enum DenyReason {
  NO_PERMISSION("권한 없음"),
  VERSION_MISMATCH("버전 불일치"),
  NOT_VISIBLE("볼_권한_없음"),
  ACTION_NOT_PERMITTED("행위_권한_없음"),
  OUT_OF_SCOPE("범위_밖"),
  PERMISSION_VERSION_CHANGED("권한 버전이 바뀜"),
  REUSE_DETECTED("재사용 탐지");

  private final String label;

  DenyReason(String label) {
    this.label = label;
  }

  /** DB에 저장하는 값 */
  public String label() {
    return label;
  }
}
