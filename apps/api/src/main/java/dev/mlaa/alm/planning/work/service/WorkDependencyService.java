package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.api.WorkDependencies;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreate;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyCreated;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnd;
import dev.mlaa.alm.planning.api.WorkDtos.DependencyEnded;
import dev.mlaa.alm.planning.api.WorkDtos.RecordRef;
import dev.mlaa.alm.planning.api.WorkDtos.WorkDependency;
import dev.mlaa.alm.planning.api.WorkDtos.WorkDependencyPage;
import dev.mlaa.alm.planning.work.domain.DependencyEdge;
import dev.mlaa.alm.planning.work.domain.DependencyRow;
import dev.mlaa.alm.planning.work.mapper.WorkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.ProjectLockPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 작업 사이의 의존 — 뒤 작업이 앞 작업을 기다린다. 끊어도 지우지 않고 끊은 시각을 남긴다.
 *
 * <p>쓰기는 공통 쓰기 틀을 지난다 — 뒤 작업 종류의 쓰기 행위로 판정하고, 허용 감사는 같은 트랜잭션, 거부 감사는 트랜잭션 밖(대상 = 뒤 작업). 프로젝트를 잠근 뒤
 * 뒤 작업의 버전을 대조하고 돌고 도는 의존인지 본다. 의존을 바꿔도 작업의 버전은 오르지 않는다. 지금 판이 승인본인 작업의 의존은 여기서 바꾸지 못한다.
 */
@Service
public class WorkDependencyService implements WorkDependencies {

  private static final Set<String> KINDS = Set.of("산출물 의존", "실행 선행", "검증 의존");

  private final WorkMapper mapper;
  private final WorkItemService works;
  private final RecordAccess records;
  private final WriteTemplate writes;
  private final ProjectLockPort projects;
  private final DbScope scope;

  WorkDependencyService(
      WorkMapper mapper,
      WorkItemService works,
      @Lazy RecordAccess records,
      @Lazy WriteTemplate writes,
      ProjectLockPort projects,
      DbScope scope) {
    this.mapper = mapper;
    this.works = works;
    this.records = records;
    this.writes = writes;
    this.projects = projects;
    this.scope = scope;
  }

  /** 작업 하나의 의존 — 이 작업이 뒤인 것 먼저, 그다음 앞인 것 */
  @Override
  @Transactional(readOnly = true)
  public WorkDependencyPage list(
      CurrentAccount current, UUID recordId, boolean includeEnded, int page, int size) {
    scope.organization(current.organizationId());
    RecordAccess.Snapshot work = works.work(current, recordId);
    ListConditions conditions = ListConditions.of(null, null, null, null, page, size, Set.of());
    List<WorkDependency> items = new ArrayList<>();
    for (DependencyRow row :
        mapper.dependencies(
            work.projectId(), recordId, includeEnded, conditions.size(), conditions.offset())) {
      items.add(
          new WorkDependency(
              row.id(),
              row.kind(),
              new RecordRef(row.afterId(), row.afterNo(), row.afterVersion(), null),
              new RecordRef(row.beforeId(), row.beforeNo(), row.beforeVersion(), null),
              row.beforeDone(),
              row.endedAt(),
              row.afterName(),
              row.afterStatus(),
              row.beforeName()));
    }
    return new WorkDependencyPage(
        items,
        mapper.countDependencies(work.projectId(), recordId, includeEnded),
        conditions.page(),
        conditions.size());
  }

  /** 잇기 — 경로의 작업(뒤 작업)이 앞 작업을 기다린다 */
  @Override
  @Transactional
  public DependencyCreated link(
      CurrentAccount current,
      UUID recordId,
      DependencyCreate request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    RecordAccess.Snapshot after = works.work(current, recordId);
    return writes.execute(
        new WriteCommand(current, after.projectId(), after.writeAction(), recordId, requestKey),
        new WriteStep<DependencyCreated>() {
          private RecordAccess.Snapshot latest = after;
          private RecordAccess.@Nullable Snapshot before;

          @Override
          public void checkVersion() {
            latest = locked(current, recordId, request.baseVersion());
          }

          @Override
          public void validate() {
            requireDraft(latest);
            if (!KINDS.contains(request.kind())) {
              throw MlaaException.field(
                  ErrorCode.SCHEMA_VIOLATION, "/kind", "정해진 의존 종류 가운데 하나여야 합니다");
            }
            if (request.beforeId().equals(recordId)) {
              throw refused("자기 자신을 앞 작업으로 고를 수 없습니다");
            }
            RecordAccess.Snapshot found = records.find(request.beforeId(), null);
            if (found == null
                || !found.kind().equals(WorkItemService.KIND)
                || !found.projectId().equals(latest.projectId())
                || found.trashed()) {
              throw refused("이 프로젝트의 작업이어야 합니다");
            }
            before = found;
            if (mapper.dependencyExists(recordId, found.id(), request.kind())) {
              throw refused("같은 종류로 이미 이어진 앞 작업입니다");
            }
            if (mapper.waitsFor(found.id(), recordId)) {
              throw refused("돌고 도는 의존은 이을 수 없습니다 — 고른 작업이 이 작업을 기다리고 있습니다");
            }
          }

          @Override
          public DependencyCreated apply() {
            RecordAccess.Snapshot target = before;
            if (target == null) {
              throw new IllegalStateException("앞 작업을 확인하지 않았다");
            }
            UUID id = Ids.next();
            mapper.insertDependency(
                id,
                current.organizationId(),
                recordId,
                target.id(),
                target.latestVersion(),
                request.kind());
            return new DependencyCreated(id);
          }

          @Override
          public UUID targetId(DependencyCreated result) {
            return recordId;
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public String auditNote() {
            return "의존 잇기";
          }

          @Override
          public Class<DependencyCreated> resultType() {
            return DependencyCreated.class;
          }
        });
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable UUID successorOf(UUID dependencyId) {
    DependencyEdge edge = mapper.dependency(dependencyId);
    return edge == null ? null : edge.afterId();
  }

  /** 끊기 — 지우지 않고 끊은 시각을 남긴다 */
  @Override
  @Transactional
  public DependencyEnded end(
      CurrentAccount current,
      UUID dependencyId,
      DependencyEnd request,
      RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    DependencyEdge edge = mapper.dependency(dependencyId);
    if (edge == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    UUID afterId = edge.afterId();
    RecordAccess.Snapshot after = works.work(current, afterId);
    return writes.execute(
        new WriteCommand(current, after.projectId(), after.writeAction(), afterId, requestKey),
        new WriteStep<DependencyEnded>() {
          private RecordAccess.Snapshot latest = after;

          @Override
          public void checkVersion() {
            latest = locked(current, afterId, request.baseVersion());
          }

          @Override
          public void validate() {
            requireDraft(latest);
          }

          @Override
          public DependencyEnded apply() {
            OffsetDateTime endedAt = mapper.endDependency(dependencyId);
            if (endedAt == null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 끊은 의존입니다");
            }
            return new DependencyEnded(dependencyId, endedAt);
          }

          @Override
          public UUID targetId(DependencyEnded result) {
            return afterId;
          }

          @Override
          public Integer baseVersion() {
            return latest.latestVersion();
          }

          @Override
          public String auditNote() {
            return "의존 끊기";
          }

          @Override
          public Class<DependencyEnded> resultType() {
            return DependencyEnded.class;
          }
        });
  }

  /** 프로젝트 → 뒤 작업의 차례로 잠근 뒤 다시 읽어, 화면이 본 버전과 지금 버전을 대조한다 */
  private RecordAccess.Snapshot locked(CurrentAccount current, UUID recordId, int baseVersion) {
    RecordAccess.Snapshot seen = works.work(current, recordId);
    projects.lock(seen.projectId());
    records.lock(recordId);
    RecordAccess.Snapshot latest = works.work(current, recordId);
    if (latest.trashed()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 작업의 의존은 바꾸지 못합니다");
    }
    if (latest.latestVersion() != baseVersion) {
      throw new MlaaException(ErrorCode.VERSION_CONFLICT);
    }
    return latest;
  }

  /** 지금 판이 승인본인 작업의 의존은 승인본의 일부라 여기서 바꾸지 못한다 */
  private static void requireDraft(RecordAccess.Snapshot work) {
    Integer approved = work.approvedVersion();
    if (approved != null && approved == work.latestVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 작업의 선후 관계는 바로 바꾸지 못합니다");
    }
  }

  private static MlaaException refused(String detail) {
    return MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/before_id", detail);
  }
}
