package dev.mlaa.foundation.records.api;

import dev.mlaa.global.common.CurrentAccount;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 다른 모듈이 기록을 읽고 새 버전을 쓰는 자리 — 변경 요청의 반영처럼 기록 엔진 밖에서 버전이 생기는 일이 쓴다.
 *
 * <p>권한 판정은 부르는 쪽이 한다. 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다.
 */
public interface RecordAccess {

  /**
   * 기록의 한 버전.
   *
   * @param id 기록
   * @param projectId 프로젝트
   * @param kind 종류
   * @param version 이 버전
   * @param latestVersion 지금 버전
   * @param approvedVersion 승인본 버전(없으면 null)
   * @param trashed 휴지통에 있는가
   * @param title 제목
   * @param values 값 묶음(딸린 줄 배열 포함 — 줄마다 line_id)
   * @param writeAction 그 종류의 쓰기 행위
   * @param description 설명(없으면 null) — 값 묶음 밖의 버전 칸
   * @param gitLink Git 링크(없으면 null) — 값 묶음 밖의 버전 칸
   */
  record Snapshot(
      UUID id,
      UUID projectId,
      String kind,
      int version,
      int latestVersion,
      @Nullable Integer approvedVersion,
      boolean trashed,
      @Nullable String title,
      Map<String, Object> values,
      String writeAction,
      @Nullable String description,
      @Nullable String gitLink) {}

  /** 지금 버전(version이 없으면)이나 그 버전. 없으면 null */
  @Nullable Snapshot find(UUID recordId, @Nullable Integer version);

  /**
   * 프로젝트의 공통 기능 영역(요구사항 문서, 제목 「공통」, 상태 후보)을 만든다 — 프로젝트 만들기와 같은 트랜잭션에서 부른다. 권한 · 감사는 프로젝트 만들기가 한다.
   * 새 기록 ID를 돌려준다
   */
  UUID createCommonArea(CurrentAccount current, UUID projectId);

  /** 기록을 현재 트랜잭션이 끝날 때까지 잠근다. 여러 대상은 ID 순서로 모두 잠근 뒤 읽고 판정한다. */
  void lock(UUID recordId);

  /** 그 판이 승인본이 됐다(직접 승인 · 승인본 변경 반영) — 이 기록의 옛 판을 가리키던 쪽에 재확인 대상을 연다. 승인 · 반영과 같은 트랜잭션에서 부른다. */
  void approved(UUID organizationId, UUID recordId, int version);

  /** 그 종류의 정의로 값을 검증한다 — 맞지 않으면 422로 실패 */
  void validate(UUID projectId, String kind, @Nullable String title, Map<String, Object> values);

  /** 변경 요청이 만든 새 버전을 넣는다 — 새 버전 번호를 돌려준다. 그 사이 버전이 올랐으면 409 */
  int writeFromChangeRequest(
      CurrentAccount current,
      UUID recordId,
      int baseVersion,
      @Nullable String title,
      Map<String, Object> values,
      UUID changeRequestId);
}
