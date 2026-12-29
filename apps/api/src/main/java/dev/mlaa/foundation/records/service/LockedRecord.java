package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.UUID;

/** 잠그고(FOR UPDATE) 다시 읽은 기록 — 휴지통 · 본 판 · 기준 판 · 승인본 판정은 이 값으로 한다 */
final class LockedRecord {

  private final RecordRow row;

  private LockedRecord(RecordRow row) {
    this.row = row;
  }

  /** 기록을 잠그고 다시 읽는다 — 그사이 옮기거나 꺼내거나 고친 것을 본다 */
  static LockedRecord lock(
      RecordMapper mapper, RecordVisibility visibility, CurrentAccount current, UUID recordId) {
    mapper.lineSeqForUpdate(recordId);
    return new LockedRecord(visibility.visible(current, recordId, null));
  }

  RecordRow row() {
    return row;
  }

  /** 휴지통에 있으면 422 value_check_failed */
  void requireNotTrashed(String message) {
    if (row.trashedAt() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, message);
    }
  }

  /** 행위 판정은 잠그기 전에 읽은 판으로 했다 — 그사이 판이 바뀌었으면 그 판정을 쓰지 않는다(409 version_conflict) */
  void requireSeenVersion(int seenVersion) {
    if (row.latestVersion() != seenVersion) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
  }

  /** 화면이 본 판이 지금 판이 아니면 409 version_conflict */
  void requireBase(int baseVersion) {
    if (row.latestVersion() != baseVersion) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
  }

  /** 지금 판이 승인본이면 422 value_check_failed — 변경 요청으로만 바뀐다 */
  void requireNotApproved(String message) {
    Integer approved = row.approvedVersion();
    if (approved != null && approved == row.latestVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, message);
    }
  }
}
