package dev.mlaa.foundation.records.api;

import dev.mlaa.foundation.records.dto.RecordDtos.RecordView;
import dev.mlaa.global.common.CurrentAccount;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
   * 새 프로젝트에 종류 규칙과 번호 발급 줄을 넣는다 — 종류 정의마다 적힌 규칙대로. 프로젝트 만들기와 같은 트랜잭션에서 부른다. 프로젝트를 만든 뒤 더한 종류는 그 종류의
   * 첫 기록을 쓸 때 같은 규칙으로 채워진다. 종류 정의의 프로젝트 씨앗대로 기록도 만든다 — 만들기 단계와 같은 부품(번호 · 입력 준비 · 정의 검증 · 가리키는 칸 검사
   * · 종류 검사 · 버전 쓰기)으로. 권한 · 감사는 프로젝트 만들기가 한다.
   *
   * @return 연결 이름(씨앗의 link) → 만든 기록. 씨앗이 없으면 빈 묶음
   */
  Map<String, UUID> prepareProject(CurrentAccount current, UUID projectId);

  /** 프로젝트 씨앗의 연결 이름 모음 — 읽기, 트랜잭션 없음. 프로젝트 모듈의 기동 확인용 */
  Set<String> seedLinks();

  /**
   * 종류마다 정한 쓰임 — 종류 정의에서 읽는다.
   *
   * @param assignable 담당을 둘 수 있는가
   * @param approvalRequest 결재를 요청할 수 있는가
   */
  record KindTraits(boolean assignable, boolean approvalRequest) {}

  /** 그 종류의 쓰임(모르는 종류면 null) */
  @Nullable KindTraits kindTraits(String kind);

  /**
   * 종류의 값을 두는 머리 표 — 버전마다 한 줄(rec_id · ver)이고, 칸 대응에 적힌 칸의 값은 값 묶음이 아니라 이 표에만 있다. 이름은 종류 정의에서만 오고
   * 등록 때 꼴을 검사한 것이다.
   *
   * @param table 표 이름(mlaa 스키마)
   * @param columns 칸 키 → 표의 칸 이름
   */
  record HeadTable(String table, Map<String, String> columns) {}

  /**
   * 그 종류의 머리 표(값을 값 묶음에만 두는 종류나 모르는 종류면 null) — 기록 버전의 값 묶음을 직접 읽는 조회는 머리 표가 있는 종류면 그 값을 붙여 읽어야 한다.
   */
  @Nullable HeadTable headTable(String kind);

  /**
   * 기록 하나가 마지막으로 바뀐 때.
   *
   * @param id 기록
   * @param kind 종류
   * @param no 번호
   * @param latestVersion 지금 버전
   * @param changedAt 지금 버전을 넣은 때와 휴지통에 넣은 때 가운데 늦은 것
   * @param trashed 휴지통에 있는가
   */
  record LastChange(
      UUID id,
      String kind,
      String no,
      int latestVersion,
      OffsetDateTime changedAt,
      boolean trashed) {}

  /**
   * 프로젝트의 기록을 마지막으로 바뀐 차례대로 — 종류와 무관하게 읽는다(종류를 주면 그 종류만, 시각을 주면 그 뒤에 바뀐 것만). 권한 판정은 부르는 쪽이 한다. 한 번에
   * 최대 500.
   */
  List<LastChange> lastChanges(
      UUID projectId, @Nullable String kind, @Nullable OffsetDateTime after, int limit);

  /** 이 기록을 가리키는 같은 프로젝트의 지금 기록 가운데 그 종류의 수(휴지통 빼고) — 칸 · 수동 링크 모두. 부르는 쪽 트랜잭션 안에서 */
  int referrerCount(UUID recordId, UUID projectId, String fromKind);

  /**
   * 고른 기록 줄의 보기 — 종류 모듈이 자기 조건 SQL로 고르면서 엔진 조각(headColumns · headFrom)과 결과 대응(RecordMapper.row)으로
   * 함께 읽은 줄을 받아, 머리 표 값 · 줄 수(withLines면 줄도)를 표마다 한 번에 붙인다. 기록 · 버전을 다시 읽지 않는다. 받은 차례 그대로. 줄을 실어 받은
   * 뒤 응답에서 빼려면 RecordView.withoutLines(). projectId 밖의 줄이 섞이면 IllegalStateException. 부르는 쪽 트랜잭션 안에서
   */
  List<RecordView> views(UUID projectId, List<RecordHead> rows, boolean withLines);

  /** 프로젝트 읽기 판정 — 프로젝트가 없거나 볼 권한이 없으면 거부 감사 한 줄을 남기고 404 not_visible. 부르는 쪽 트랜잭션 안에서 */
  void requireProjectVisible(CurrentAccount current, UUID projectId);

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
