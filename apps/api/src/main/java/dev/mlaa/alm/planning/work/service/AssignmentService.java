package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.api.AssignmentDtos.Assignment;
import dev.mlaa.alm.planning.api.AssignmentDtos.AssignmentView;
import dev.mlaa.alm.planning.api.AssignmentDtos.ShownAssignee;
import dev.mlaa.alm.planning.api.AssignmentDtos.Write;
import dev.mlaa.alm.planning.api.Assignments;
import dev.mlaa.alm.planning.work.domain.AssignmentRow;
import dev.mlaa.alm.planning.work.mapper.AssignmentMapper;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.spi.AssignmentReader;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 담당 — 기록에 붙은 책임 구성원. 권한을 주지 않고 기록 버전도 올리지 않는다.
 *
 * <p>쓰기는 공통 쓰기 틀을 지난다 — 행위 P-ASSIGN(그 기록의 프로젝트 범위), 허용 감사는 같은 트랜잭션, 거부 · 충돌 감사는 트랜잭션 밖(대상 = 기록).
 * 보이는 담당은 계산한다: 직접 담당, 없으면 소속 기능 영역의 직접 담당(물려받음).
 */
@Service
public class AssignmentService implements AssignmentReader, Assignments {

  private static final String ACTION = "P-ASSIGN";

  /** 요구가 든 기능 영역의 칸 */
  private static final String AREA_FIELD = "req.group";

  private final AssignmentMapper mapper;
  private final RecordAccess records;
  private final WriteTemplate writes;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final AssigneeEditRights editRights;

  AssignmentService(
      AssignmentMapper mapper,
      @Lazy RecordAccess records,
      @Lazy WriteTemplate writes,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      AssigneeEditRights editRights) {
    this.editRights = editRights;
    this.mapper = mapper;
    this.records = records;
    this.writes = writes;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
  }

  // ---------------------------------------------------------------- 읽기

  @Override
  @Transactional(readOnly = true)
  public AssignmentView get(CurrentAccount current, UUID recordId) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> {
          scope.organization(current.organizationId());
          return view(visible(current, recordId));
        });
  }

  // ---------------------------------------------------------------- 쓰기

  @Override
  @Transactional
  public AssignmentView write(
      CurrentAccount current,
      UUID recordId,
      Write request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordAccess.Snapshot record = visible(current, recordId);
    return writes.execute(
        new WriteCommand(current, record.projectId(), ACTION, recordId, requestKey),
        new WriteStep<AssignmentView>() {
          private RecordAccess.Snapshot latest = record;
          private @Nullable AssignmentRow before;

          @Override
          public void checkVersion() {
            // 대상 기록을 잠근 뒤 지금 담당을 다시 읽어 화면이 본 것과 대조한다
            records.lock(recordId);
            latest = visible(current, recordId);
            before = mapper.current(recordId);
            UUID seen = request.currentAssignmentId();
            if (!Objects.equals(seen, before == null ? null : before.id())) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
          }

          @Override
          public void validate() {
            // 담당을 둘 수 있는 종류는 종류 정의가 정한다
            RecordAccess.KindTraits traits = records.kindTraits(latest.kind());
            if (traits == null || !traits.assignable()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "담당을 둘 수 없는 기록 종류입니다");
            }
            requireNotRecoveryHold();
            UUID member = request.memberId();
            if (member != null && !mapper.assignable(member)) {
              throw MlaaException.field(
                  ErrorCode.VALUE_CHECK_FAILED, "/member_id", "이 조직에서 담당을 맡을 수 있는 구성원이 아닙니다");
            }
          }

          @Override
          public AssignmentView apply() {
            AssignmentRow old = before;
            UUID member = request.memberId();
            // 바꾸기 = 옛 줄에 끊은 시각 + 새 줄, 풀기 = 끊은 시각만
            if (old != null) {
              mapper.end(old.id());
            }
            if (member != null) {
              mapper.insert(Ids.next(), current.organizationId(), recordId, member);
            }
            return view(latest);
          }

          @Override
          public UUID targetId(AssignmentView result) {
            return recordId;
          }

          @Override
          public Class<AssignmentView> resultType() {
            return AssignmentView.class;
          }
        });
  }

  /**
   * 서비스 관리자 복구의 차단 시간 동안에는 담당을 바꾸지 못한다 — 차단 시간이 아직 구현되지 않아 이 검사 자리만 둔다. 차단 시간이 생기면 여기서 422로 거부한다.
   */
  private static void requireNotRecoveryHold() {}

  // ---------------------------------------------------------------- 기록 엔진이 읽는 면

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public Map<UUID, Current> current(Collection<UUID> recordIds) {
    Map<UUID, Current> found = new LinkedHashMap<>();
    if (recordIds.isEmpty()) {
      return found;
    }
    for (AssignmentRow row : mapper.currentOf(recordIds)) {
      found.put(row.targetId(), current(row));
    }
    return found;
  }

  private static Current current(AssignmentRow row) {
    return new Current(row.id(), row.targetId(), row.memberId(), row.connected());
  }

  /** 기록의 직접 담당과 보이는 담당 — 요구는 소속 기능 영역의 직접 담당을 물려받는다 */
  private AssignmentView view(RecordAccess.Snapshot record) {
    AssignmentRow direct = mapper.current(record.id());
    AssignmentRow area = null;
    if (direct == null && record.values().get(AREA_FIELD) instanceof String areaId) {
      area = mapper.current(UUID.fromString(areaId));
    }
    Shown shown =
        AssignmentReader.shown(
            direct == null ? null : current(direct), area == null ? null : current(area));
    return new AssignmentView(
        direct == null ? null : new Assignment(direct.id(), direct.targetId(), direct.memberId()),
        shown == null
            ? null
            : new ShownAssignee(
                shown.memberId(),
                shown.sourceRecordId(),
                shown.inherited(),
                // 편집 권한 표지는 작업일 때만 채운다(다른 종류는 비움)
                record.kind().equals(WorkItemService.KIND)
                    ? editRights.canEdit(record.projectId(), shown.memberId())
                    : null));
  }

  /** 기록이 든 프로젝트의 내용을 볼 수 없으면 없는 것으로 답한다(거부 감사를 남긴다) */
  private RecordAccess.Snapshot visible(CurrentAccount current, UUID recordId) {
    RecordAccess.Snapshot snapshot = records.find(recordId, null);
    if (snapshot == null || !permissions.allowed(current, "P-VIEW-CONTENT", snapshot.projectId())) {
      audit.denied(current, "P-VIEW-CONTENT", recordId, DenyReason.NOT_VISIBLE);
      throw new MlaaException(ErrorCode.NOT_VISIBLE).audited();
    }
    return snapshot;
  }
}
