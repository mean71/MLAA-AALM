package dev.mlaa.foundation.records.api;

import dev.mlaa.foundation.records.dto.RecordDtos.AreaPage;
import dev.mlaa.foundation.records.dto.RecordDtos.Comparison;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordPage;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.foundation.records.dto.RecordDtos.RequirementPage;
import dev.mlaa.foundation.records.dto.RecordDtos.VersionPage;
import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 기록을 읽는 자리 — 화면의 조회와 같은 연산이다. 권한 판정과 거부 감사는 구현이 한다. */
public interface RecordReads {

  /** 기록 한 건 — 지금 버전(version이 없으면)이나 그 버전 */
  RecordView get(CurrentAccount current, UUID recordId, @Nullable Integer version);

  /** 두 버전 비교 */
  Comparison compare(CurrentAccount current, UUID recordId, int fromVersion, int toVersion);

  /** 버전 목록 */
  VersionPage versions(
      CurrentAccount current,
      UUID recordId,
      @Nullable UUID versionRecordId,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size);

  /** 종류별 기록 목록 */
  RecordPage list(
      CurrentAccount current,
      UUID projectId,
      @Nullable String kind,
      boolean withLines,
      boolean trash,
      Map<String, @Nullable String> unsupported,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size);

  /** 요구 목록 */
  RequirementPage requirements(
      CurrentAccount current,
      UUID projectId,
      @Nullable String classification,
      @Nullable String areaId,
      @Nullable String release,
      @Nullable String moscow,
      @Nullable String state,
      boolean includeDiscarded,
      @Nullable String only,
      @Nullable String include,
      @Nullable String search,
      @Nullable String sort,
      int page,
      int size);

  /** 기능 영역 목록 */
  AreaPage areas(
      CurrentAccount current, UUID projectId, boolean includeDiscarded, @Nullable String use);
}
