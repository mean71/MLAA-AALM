package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.changerequest.domain.RecheckStateCount;
import dev.mlaa.foundation.changerequest.domain.RecheckTargetListRow;
import dev.mlaa.foundation.changerequest.domain.RecheckTargetRow;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Close;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Closed;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Item;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.Page;
import dev.mlaa.foundation.changerequest.dto.RecheckTargetDtos.StateCount;
import dev.mlaa.foundation.changerequest.mapper.RecheckTargetMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.spi.VersionFollowers;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ImpactPreviewPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 재확인 대상 — 기록이 새 버전이 되면 그 기록의 옛 버전을 가리키던 기록마다 「다시 볼 것」이 생긴다.
 *
 * <p>새 버전과 같은 트랜잭션에서 만든다. 같은 원인 기록 · 영향 기록 · 링크 종류 · 줄의 재확인 대상이 열려 있으면 새로 만들지 않는다. 시스템은 재확인 대상을 스스로
 * 닫지 않는다. 계산 · 생성은 승인 전 영향 미리보기와 같은 질의 하나를 쓴다({@link ImpactPreviewPort}).
 *
 * <p>닫기는 사람만 한다 — 항목마다 해결 유형 하나와 닫은 계정 · 때를 남기고 다시 열지 않는다. 갱신함 · 영향 없음이면 그 재확인을 낳은 링크를 끊고 원인의 지금
 * 버전을 가리키는 새 줄을 같은 처리에서 만든다(낡은 버전 참조가 남지 않게).
 */
@Service
public class RecheckTargetService implements VersionFollowers {

  /** 계약의 해결 유형 */
  private static final Set<String> CLOSES = Set.of("갱신함", "영향 없음", "보류", "취소");

  /** 상태별 수를 싣는 차례 — 열림 뒤에 해결 유형 넷 */
  private static final List<String> STATES = List.of("열림", "갱신함", "영향 없음", "보류", "취소");

  /** 닫으면 낳은 링크를 원인의 지금 버전으로 옮기는 해결 유형 */
  private static final Set<String> RELINK = Set.of("갱신함", "영향 없음");

  private static final String UPDATED = "갱신함";
  private static final String NO_IMPACT = "영향 없음";

  /** 닫기의 행위 — 영향받은 기록 종류의 쓰기 행위도 함께 본다 */
  private static final String CLOSE_ACTION = "P-IMPACT-CLOSE";

  /** 목록에서 정렬할 수 있는 열 */
  private static final Set<String> SORTABLE =
      Set.of("kind", "cause_ver", "target_ver", "via_kind", "close", "recheck_target_at");

  private final RecheckTargetMapper mapper;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final ImpactPreviewService previews;
  private final RecordAccess records;
  private final WriteTemplate writes;

  RecheckTargetService(
      RecheckTargetMapper mapper,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      ImpactPreviewService previews,
      @Lazy RecordAccess records,
      @Lazy WriteTemplate writes) {
    this.mapper = mapper;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.previews = previews;
    this.records = records;
    this.writes = writes;
  }

  /** 기록의 직접 승인(결재 요청에서 연 승인 포함)이 부른다 — 변경 요청 반영은 계획을 직접 연다 */
  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void created(UUID organizationId, UUID recordId, int version) {
    previews.open(organizationId, previews.planForRecord(recordId, version));
  }

  /**
   * 목록 조건.
   *
   * @param causeId 원인 기록
   * @param targetId 영향받는 기록
   * @param close 해결 유형(고르지 않으면 열린 것만)
   * @param includeClosed 닫힌 것 포함 — 해결 유형을 고르지 않았을 때 열린 것과 닫힌 것을 함께
   * @param search 찾기 글자
   * @param filter 열 규칙(받지 않음)
   * @param sort 정렬
   * @param group 묶기(받지 않음)
   * @param page 쪽 번호
   * @param size 쪽 크기
   */
  public record ListQuery(
      @Nullable UUID causeId,
      @Nullable UUID targetId,
      @Nullable String close,
      boolean includeClosed,
      @Nullable String search,
      @Nullable List<String> filter,
      @Nullable String sort,
      @Nullable String group,
      int page,
      int size) {}

  @Transactional(readOnly = true)
  public Page list(CurrentAccount current, UUID projectId, ListQuery query) {
    return AuditLog.attempt(
        audit, current, "P-VIEW-CONTENT", projectId, () -> listWork(current, projectId, query));
  }

  private Page listWork(CurrentAccount current, UUID projectId, ListQuery query) {
    scope.organization(current.organizationId());
    if (!mapper.projectExists(projectId)
        || !permissions.allowed(current, "P-VIEW-CONTENT", projectId)) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    String given = query.close();
    String close = given == null || given.isBlank() ? null : given.strip();
    if (close != null && !CLOSES.contains(close)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/close", "해결 유형은 갱신함 · 영향 없음 · 보류 · 취소 가운데 하나입니다");
    }
    ListConditions conditions =
        ListConditions.of(
            query.search(),
            query.filter(),
            query.sort(),
            query.group(),
            query.page(),
            query.size(),
            SORTABLE);
    boolean includeClosed = query.includeClosed();
    List<Item> items =
        mapper
            .list(projectId, query.causeId(), query.targetId(), close, includeClosed, conditions)
            .stream()
            .map(RecheckTargetService::item)
            .toList();
    List<RecheckStateCount> counted =
        mapper.stateCounts(projectId, query.causeId(), query.targetId(), conditions);
    List<StateCount> stateCounts =
        STATES.stream()
            .map(state ->
                new StateCount(
                    state,
                    counted.stream()
                        .filter(row -> state.equals(row.close() == null ? "열림" : row.close()))
                        .mapToInt(RecheckStateCount::count)
                        .sum()))
            .toList();
    return new Page(
        items,
        mapper.count(
            projectId, query.causeId(), query.targetId(), close, includeClosed, conditions),
        conditions.page(),
        conditions.size(),
        stateCounts);
  }

  // ---------------------------------------------------------------- 닫기

  /**
   * 재확인 대상 하나를 해결 유형 하나로 닫는다. 공통 쓰기 틀을 지난다 — 행위 P-IMPACT-CLOSE(영향받은 기록의 프로젝트), 허용 감사는 같은 트랜잭션, 거부 ·
   * 충돌 감사는 트랜잭션 밖(대상 = 영향받은 기록). 같은 요청 ID로 다시 오면 처음 결과를 돌려준다.
   */
  @Transactional
  public Closed close(
      CurrentAccount current, Close request, RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    UUID id = request.id();
    String given = request.close();
    String close = given == null ? null : given.strip();
    if (id == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/id", "재확인 대상이 필요합니다");
    }
    if (close == null || !CLOSES.contains(close)) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/close", "해결 유형은 갱신함 · 영향 없음 · 보류 · 취소 가운데 하나입니다");
    }
    RecheckTargetRow found = mapper.findOne(id);
    RecordAccess.Snapshot affected = found == null ? null : records.find(found.targetId(), null);
    if (found == null
        || affected == null
        || !permissions.allowed(current, "P-VIEW-CONTENT", affected.projectId())) {
      audit.denied(current, CLOSE_ACTION, id, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    UUID targetId = found.targetId();
    String reason = blankToNull(request.reason());
    return writes.execute(
        new WriteCommand(current, affected.projectId(), CLOSE_ACTION, targetId, requestKey),
        new WriteStep<Closed>() {
          private RecordAccess.Snapshot target = affected;
          private RecheckTargetRow row = found;

          @Override
          public void checkVersion() {
            // 차례: 영향받은 기록 → 재확인 줄. 다른 요청이 먼저 닫았으면 상태가 앞서 바뀐 것이다
            records.lock(targetId);
            target = Objects.requireNonNull(records.find(targetId, null));
            row = Objects.requireNonNull(mapper.lockOne(id));
            if (row.close() != null) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT, "이미 닫힌 재확인 대상입니다");
            }
          }

          @Override
          public void validate() {
            if (!current.human()) {
              // 닫기는 사람만 — 연결(에이전트) 주체는 권한이 있어도 닫지 못한다
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "재확인 대상은 사람이 닫습니다");
            }
            if (!permissions.allowed(current, target.writeAction(), target.projectId())) {
              throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED, "영향받은 기록의 쓰기 권한이 있어야 닫습니다");
            }
            Integer fixVersion = request.fixVersion();
            UUID fixChangeRequest = request.fixChangeRequest();
            if (UPDATED.equals(close)) {
              if (fixVersion == null && fixChangeRequest == null) {
                throw MlaaException.field(
                    ErrorCode.VALUE_CHECK_FAILED, "/fix_ver", "갱신함은 갱신한 버전이나 변경 요청이 필요합니다");
              }
              if (fixVersion != null
                  && (fixVersion <= row.targetVersion()
                      || fixVersion > target.latestVersion()
                      || !mapper.versionExists(targetId, fixVersion))) {
                throw MlaaException.field(
                    ErrorCode.VALUE_CHECK_FAILED,
                    "/fix_ver",
                    "갱신한 버전은 기대던 버전 " + row.targetVersion() + "보다 새 버전이어야 합니다");
              }
              if (fixChangeRequest != null
                  && !mapper.changeRequestTargets(fixChangeRequest, targetId)) {
                throw MlaaException.field(
                    ErrorCode.VALUE_CHECK_FAILED, "/fix_cp_id", "그 기록을 대상으로 한 변경 요청이 아닙니다");
              }
            } else if (fixVersion != null || fixChangeRequest != null) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/fix_ver", "갱신한 버전은 갱신함일 때만 적습니다");
            }
            if (NO_IMPACT.equals(close) && reason == null) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/reason", "영향 없음은 그렇게 본 이유가 필요합니다");
            }
          }

          @Override
          public Closed apply() {
            int closed =
                mapper.close(
                    id,
                    close,
                    reason,
                    request.fixVersion(),
                    request.fixChangeRequest(),
                    current.accountId());
            if (closed != 1) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT, "이미 닫힌 재확인 대상입니다");
            }
            if (RELINK.contains(close)) {
              RecordAccess.Snapshot cause = records.find(row.causeId(), null);
              if (cause != null) {
                for (UUID link :
                    mapper.staleLinks(
                        targetId,
                        row.causeId(),
                        row.viaKind(),
                        row.targetItem(),
                        cause.latestVersion())) {
                  mapper.relink(link, Ids.next(), cause.latestVersion(), target.latestVersion());
                }
              }
            }
            return new Closed(id);
          }

          @Override
          public UUID targetId(Closed result) {
            return targetId;
          }

          @Override
          public Integer baseVersion() {
            return target.latestVersion();
          }

          @Override
          public Class<Closed> resultType() {
            return Closed.class;
          }
        });
  }

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  private static Item item(RecheckTargetListRow row) {
    return new Item(
        row.id(),
        row.causeKind(),
        row.causeId(),
        row.causeVersion(),
        row.causeNo(),
        row.causeTitle(),
        row.targetId(),
        row.targetVersion(),
        row.targetKind(),
        row.targetNo(),
        row.targetTitle(),
        row.viaKind(),
        row.close(),
        row.reason(),
        row.closedBy(),
        row.closedAt());
  }
}
