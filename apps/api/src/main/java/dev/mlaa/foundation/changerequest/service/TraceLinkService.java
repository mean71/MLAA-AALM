package dev.mlaa.foundation.changerequest.service;

import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.audit.api.DenyReason;
import dev.mlaa.foundation.changerequest.api.TraceLinks;
import dev.mlaa.foundation.changerequest.domain.RecheckMark;
import dev.mlaa.foundation.changerequest.domain.TraceLinkRow;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.End;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Ended;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Item;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Linked;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Page;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.StaleItem;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.StalePage;
import dev.mlaa.foundation.changerequest.dto.TraceLinkDtos.Write;
import dev.mlaa.foundation.changerequest.mapper.TraceLinkMapper;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.WriteCommand;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.api.WriteTemplate;
import dev.mlaa.foundation.records.spi.FieldReferences;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.DbScope;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.ListConditions;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.AuthorizationPort;
import dev.mlaa.global.port.ProjectLockPort;
import dev.mlaa.global.port.RequestLedgerPort;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 추적 링크 — 기록과 기록을 ID와 그때의 버전으로 잇는다.
 *
 * <p>사람이 잇는 연결과, 칸이 다른 기록을 가리켜서 생기는 연결(칸 참조)이 한 표에 있다. 끊으면 지우지 않고 끊은 때를 적는다. 칸 참조 연결은 사람이 끊지 못하고, 그
 * 칸을 고친 새 버전이 들어올 때 기록 엔진이 맞춘다. 상대가 그 뒤에 새 버전이 됐으면 「낡은 버전 참조」로 보인다(계산).
 *
 * <p>사람의 잇기 · 끊기는 공통 쓰기 틀을 지난다 — 출발 기록 종류의 쓰기 행위로 판정하고, 허용 감사는 같은 트랜잭션, 거부 감사는 트랜잭션 밖(대상 = 출발 기록).
 */
@Service
public class TraceLinkService implements FieldReferences, TraceLinks {

  /** 지금 지은 종류만 받는다 — 나머지 종류는 저마다의 검사(이유 필수 · 판정 · 줄 고르기)와 함께 그 쪽을 지을 때 연다 */
  private static final Set<String> KINDS =
      Set.of("관련", "근거", "만족", "대체", "보완", "포함", "출처", "상위", "요구–WBS 연결", "대응");

  /** 작업이 맡은 요구 — 작업(출발) → 요구(상대) */
  private static final String WORK_LINK = "요구–WBS 연결";

  private static final String WORK = "WBS 요소";

  /** 상위 요구 — 하위(출발) → 상위(상대), 둘 다 같은 프로젝트의 요구, 기록마다 지금 상위 하나 */
  private static final String PARENT = "상위";

  private static final String REQUIREMENT = "요구";

  /** 대응 — 대응책(출발) → 위협(상대). 위협 하나에 대응책 여럿, 대응책 하나에 위협 여럿 */
  private static final String MITIGATES = "대응";

  private static final String COUNTERMEASURE = "대응책";

  private static final String THREAT = "위협";

  /** 결정 — 대체 · 보완은 결정끼리만 잇고, 대상 조항은 결정의 조항 번호다 */
  private static final String DECISION = "결정";

  private static final Set<String> BETWEEN_DECISIONS = Set.of("대체", "보완");

  /** 결정의 조항 줄 배열과 조항 번호 칸 */
  private static final String CLAUSES = "dcl_lines";

  private static final String CLAUSE_NO = "dcl.no";

  /** 상위를 거슬러 오를 때의 안전 한도 — 정상 자료는 순환이 없어 여기에 닿지 않는다 */
  private static final int MAX_DEPTH = 10_000;

  /** 사람이 이은 살아 있는 링크의 겹침을 막는 DB 유일 색인 */
  private static final String MANUAL_UNIQUE = "ux_trace_link__manual";

  private final TraceLinkMapper mapper;
  private final RecordAccess records;
  private final AuthorizationPort permissions;
  private final AuditLog audit;
  private final DbScope scope;
  private final WriteTemplate writes;
  private final ProjectLockPort projects;

  TraceLinkService(
      TraceLinkMapper mapper,
      @Lazy RecordAccess records,
      AuthorizationPort permissions,
      AuditLog audit,
      DbScope scope,
      @Lazy WriteTemplate writes,
      ProjectLockPort projects) {
    this.mapper = mapper;
    this.records = records;
    this.permissions = permissions;
    this.audit = audit;
    this.scope = scope;
    this.writes = writes;
    this.projects = projects;
  }

  // ---------------------------------------------------------------- 잇기

  @Override
  @Transactional
  public Linked link(
      CurrentAccount current, Write request, RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    if (request.id() != null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION,
          "/id",
          "이 연산은 잇기만 합니다 — 끊기는 /api/v1/trace-links/{trace_link_id}/end");
    }
    UUID fromId = request.fromId();
    String kind = request.kind();
    if (fromId == null || kind == null) {
      throw new MlaaException(ErrorCode.SCHEMA_VIOLATION, "출발 기록 · 링크 종류가 필요합니다");
    }
    if (request.toId() == null && request.toPubId() == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION,
          "/to_id",
          "상대 기록이나 상대 확정본이 필요합니다 — 끊기는 /api/v1/trace-links/{trace_link_id}/end");
    }
    if (request.toId() != null && request.toVersion() == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/to_ver", "상대 기록의 본 버전이 필요합니다");
    }
    if (PARENT.equals(kind) && request.fromVersion() == null) {
      throw MlaaException.field(
          ErrorCode.SCHEMA_VIOLATION, "/from_ver", "상위를 이을 때는 출발 기록의 본 버전이 필요합니다");
    }
    if (request.fromItem() != null && request.fromVersion() == null) {
      throw MlaaException.field(ErrorCode.SCHEMA_VIOLATION, "/from_ver", "출발 줄을 고르면 출발 버전이 필요합니다");
    }
    RecordAccess.Snapshot from = visible(current, fromId);
    return writes.execute(
        new WriteCommand(current, from.projectId(), from.writeAction(), fromId, requestKey),
        new WriteStep<Linked>() {
          private RecordAccess.Snapshot source = from;
          private RecordAccess.@Nullable Snapshot target;

          @Override
          public void checkVersion() {
            if (PARENT.equals(kind)) {
              // 순환 검사는 프로젝트의 상위 그래프 전체를 본다 — 프로젝트를 먼저 잠그고(차례: 프로젝트 → 기록) 다시 읽는다
              projects.lock(from.projectId());
            }
            UUID toId = request.toId();
            // 출발 · 상대를 ID 차례로 잠근다(반영이 대상을 잠그는 차례와 같음). 출발은 고치는 쓰기와 같은 배타 잠금, 상대는 공유 잠금 —
            // 상대를 고치는 반영이 끝나기 전에는 상대의 판을 읽지 않아 반영이 고정한 영향 계획에서 빠지는 링크가 생기지 않는다
            List<UUID> order =
                toId == null || toId.equals(fromId)
                    ? List.of(fromId)
                    : Stream.of(fromId, toId).sorted().toList();
            for (UUID id : order) {
              if (id.equals(fromId)) {
                records.lock(fromId);
              } else {
                mapper.lockShared(id);
              }
            }
            source = visible(current, fromId);
            Integer seenFrom = request.fromVersion();
            if (seenFrom != null && seenFrom != source.latestVersion()) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
            if (toId != null) {
              target = records.find(toId, null);
              Integer seenTo = request.toVersion();
              if (target != null && seenTo != null && seenTo != target.latestVersion()) {
                throw new MlaaException(ErrorCode.VERSION_CONFLICT);
              }
            }
          }

          @Override
          public void validate() {
            if (request.toPubId() != null
                || request.fromItem() != null
                || request.toItem() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "확정본 · 줄을 고른 링크는 아직 받지 않습니다");
            }
            RecordAccess.Snapshot to = target;
            if (to == null
                || to.trashed()
                || !permissions.allowed(current, "P-VIEW-CONTENT", to.projectId())) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "상대 기록을 찾을 수 없습니다");
            }
            if (source.trashed()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 기록에는 잇지 못합니다");
            }
            if (!KINDS.contains(kind)) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "아직 받지 않는 링크 종류입니다");
            }
            if (fromId.equals(to.id())) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "자기 자신에게는 잇지 못합니다");
            }
            if (!source.projectId().equals(to.projectId())) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "같은 프로젝트의 기록끼리만 잇습니다");
            }
            if (mapper.openExists(fromId, to.id(), kind)) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 이어져 있습니다");
            }
            if (WORK_LINK.equals(kind)
                && !(WORK.equals(source.kind()) && REQUIREMENT.equals(to.kind()))) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "요구–WBS 연결은 작업에서 요구로만 잇습니다");
            }
            if (PARENT.equals(kind)) {
              requireParentAllowed(source, to);
            }
            if (MITIGATES.equals(kind)
                && !(COUNTERMEASURE.equals(source.kind()) && THREAT.equals(to.kind()))) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "대응 연결은 대응책에서 위협으로만 잇습니다");
            }
            if (BETWEEN_DECISIONS.contains(kind)
                && !(DECISION.equals(source.kind()) && DECISION.equals(to.kind()))) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "대체 · 보완은 같은 프로젝트의 결정끼리만 잇습니다");
            }
            requireClause(to, blankToNull(request.toClause()));
          }

          @Override
          public Linked apply() {
            RecordAccess.Snapshot to = Objects.requireNonNull(target);
            UUID id = Ids.next();
            if (PARENT.equals(kind)) {
              // 지금 상위는 기록마다 하나 — 같은 처리에서 옛 상위를 끊고 새 링크
              mapper.endParent(fromId);
            }
            try {
              mapper.insert(
                  id,
                  current.organizationId(),
                  fromId,
                  to.id(),
                  to.latestVersion(),
                  kind,
                  blankToNull(request.toClause()),
                  blankToNull(request.reason()),
                  null,
                  source.latestVersion());
            } catch (DuplicateKeyException e) {
              // 동시에 같은 연결을 이으면 DB 유일 색인이 막는다 — 그 색인일 때만 「이미 이어짐」
              if (String.valueOf(e.getMessage()).contains(MANUAL_UNIQUE)) {
                throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 이어져 있습니다");
              }
              throw e;
            }
            return new Linked(
                id, fromId, source.latestVersion(), to.id(), to.latestVersion(), kind);
          }

          @Override
          public UUID targetId(Linked result) {
            return fromId;
          }

          @Override
          public Integer baseVersion() {
            return source.latestVersion();
          }

          @Override
          public Class<Linked> resultType() {
            return Linked.class;
          }
        });
  }

  // ---------------------------------------------------------------- 끊기

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public @Nullable UUID sourceOf(UUID id) {
    TraceLinkRow link = mapper.find(id);
    return link == null ? null : link.fromId();
  }

  @Override
  @Transactional
  public Ended end(
      CurrentAccount current, UUID id, End request, RequestLedgerPort.@Nullable Key requestKey) {
    scope.organization(current.organizationId());
    TraceLinkRow link = mapper.find(id);
    if (link == null) {
      throw new MlaaException(ErrorCode.NOT_VISIBLE);
    }
    UUID fromId = link.fromId();
    RecordAccess.Snapshot from = visible(current, fromId);
    return writes.execute(
        new WriteCommand(current, from.projectId(), from.writeAction(), fromId, requestKey),
        new WriteStep<Ended>() {
          private RecordAccess.Snapshot source = from;

          @Override
          public void checkVersion() {
            records.lock(fromId);
            source = visible(current, fromId);
            if (!Objects.equals(request.baseVersion(), source.latestVersion())) {
              throw new MlaaException(ErrorCode.VERSION_CONFLICT);
            }
          }

          @Override
          public void validate() {
            if (source.trashed()) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있는 기록의 링크는 끊지 못합니다");
            }
            if (link.fromField() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "칸이 가리켜서 생긴 연결은 그 칸을 고쳐서 끊습니다");
            }
            if (PARENT.equals(link.kind()) && source.approvedVersion() != null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인본이 있는 요구의 상위는 변경 요청으로 바꿉니다");
            }
          }

          @Override
          public Ended apply() {
            OffsetDateTime endedAt = mapper.end(id);
            if (endedAt == null) {
              throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 끊은 연결입니다");
            }
            return new Ended(id, endedAt);
          }

          @Override
          public UUID targetId(Ended result) {
            return fromId;
          }

          @Override
          public Integer baseVersion() {
            return source.latestVersion();
          }

          @Override
          public Class<Ended> resultType() {
            return Ended.class;
          }
        });
  }

  // ---------------------------------------------------------------- 목록

  @Override
  @Transactional(readOnly = true)
  public Page list(CurrentAccount current, UUID recordId, boolean incoming, boolean withEnded) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> listWork(current, recordId, incoming, withEnded));
  }

  /**
   * 저장된 방향 그대로 낸다. 나감(out)이면 표시 상대 = 상대 끝(상대 판 = to_ver), 들어옴(in)이면 표시 상대 = 출발 끝(상대 판 = from_ver —
   * 옛 링크는 판 미확인이라 낡음 표지를 비운다).
   */
  private Page listWork(
      CurrentAccount current, UUID recordId, boolean incoming, boolean withEnded) {
    scope.organization(current.organizationId());
    visible(current, recordId);
    List<Item> items = new ArrayList<>();
    for (TraceLinkRow row : mapper.ofRecord(recordId, incoming, withEnded)) {
      // 볼 수 없는 표시 상대의 링크는 줄과 건수에서 뺀다
      if (!permissions.allowed(current, "P-VIEW-CONTENT", row.otherProjectId())) {
        continue;
      }
      Integer shownVersion = incoming ? row.fromVersion() : Integer.valueOf(row.toVersion());
      items.add(
          new Item(
              row.id(),
              row.kind(),
              row.fromId(),
              row.fromVersion(),
              row.toId(),
              row.toVersion(),
              row.toPubId(),
              row.fromItem(),
              row.toItem(),
              row.toClause(),
              row.fromField(),
              row.endedAt(),
              shownVersion == null ? null : row.otherLatest() > shownVersion,
              row.otherArchived(),
              row.otherKind(),
              row.otherLatest()));
    }
    return new Page(items, items.size(), 1, Math.max(items.size(), 1));
  }

  // ---------------------------------------------------------------- 낡은 링크 · 가리키는 기록

  /**
   * 기록의 낡은 링크 — 이 기록에서 나가는 살아 있는 링크 가운데 상대가 그 뒤 새 판이 됐거나(낡은 버전 참조) 보관된 것. 낡음은 기록의 추적 링크 목록과 같은 식이고,
   * 그 상대가 원인인 이 기록의 재확인 대상이 있으면 그 표지를 붙인다. 볼 수 없는 상대는 줄 · 건수에서 뺀다.
   */
  @Transactional(readOnly = true)
  public StalePage staleLinks(CurrentAccount current, UUID recordId, ListConditions conditions) {
    return AuditLog.attempt(
        audit,
        current,
        "P-VIEW-CONTENT",
        recordId,
        () -> {
          scope.organization(current.organizationId());
          visible(current, recordId);
          List<RecheckMark> marks = mapper.rechecks(recordId);
          List<StaleItem> items = new ArrayList<>();
          for (TraceLinkRow row : sorted(mapper.ofRecord(recordId, false, false))) {
            boolean stale = row.otherLatest() > row.toVersion();
            if ((!stale && !row.otherArchived())
                || !permissions.allowed(current, "P-VIEW-CONTENT", row.otherProjectId())
                || !matches(row, conditions.search())) {
              continue;
            }
            RecheckMark mark = mark(marks, recordId, row.toId());
            items.add(
                new StaleItem(
                    row.toId(),
                    row.toVersion(),
                    row.otherLatest(),
                    stale,
                    row.otherArchived(),
                    mark != null && mark.close() == null,
                    mark == null ? null : mark.targetId(),
                    mark == null ? null : mark.targetVersion(),
                    mark == null ? null : mark.close()));
          }
          return new StalePage(
              slice(items, conditions), items.size(), conditions.page(), conditions.size());
        });
  }

  /** 기본 차례 — 표시 상대의 종류, 그 안은 번호 */
  private static List<TraceLinkRow> sorted(List<TraceLinkRow> rows) {
    return rows.stream()
        .sorted(
            Comparator.comparing(TraceLinkRow::otherKind)
                .thenComparing(TraceLinkRow::otherNo)
                .thenComparing(TraceLinkRow::id))
        .toList();
  }

  /** 찾기 — 표시 상대의 번호 · 제목 · 링크 종류 */
  private static boolean matches(TraceLinkRow row, @Nullable String search) {
    if (search == null) {
      return true;
    }
    String needle = search.toLowerCase(Locale.ROOT);
    return (row.otherNo() + ' ' + Objects.toString(row.otherTitle(), "") + ' ' + row.kind())
        .toLowerCase(Locale.ROOT)
        .contains(needle);
  }

  /** 영향받는 기록 · 원인 기록이 맞는 재확인 대상 가운데 첫 줄(열린 것이 먼저) */
  private static @Nullable RecheckMark mark(List<RecheckMark> marks, UUID targetId, UUID causeId) {
    for (RecheckMark mark : marks) {
      if (mark.targetId().equals(targetId) && causeId.equals(mark.causeId())) {
        return mark;
      }
    }
    return null;
  }

  private static <T> List<T> slice(List<T> items, ListConditions conditions) {
    int from = (int) Math.min(items.size(), conditions.offset());
    int to = Math.min(items.size(), from + conditions.size());
    return List.copyOf(items.subList(from, to));
  }

  // ---------------------------------------------------------------- 칸 참조(기록 엔진이 부른다)

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void sync(UUID organizationId, UUID recordId, int version, List<Reference> references) {
    List<String> keep = new ArrayList<>();
    for (Reference reference : references) {
      keep.add(reference.field() + '\u0001' + reference.toId() + '\u0001' + reference.linkKind());
    }
    // 대상이 바뀌었거나 칸이 빈 연결은 끊고, 같은 대상이면 그대로 둔다(이을 때의 버전도 그대로)
    mapper.endFieldReferences(recordId, keep);
    for (Reference reference : references) {
      if (mapper.fieldReferenceExists(
          recordId, reference.field(), reference.toId(), reference.linkKind())) {
        continue;
      }
      // 가리킬 기록을 공유 잠금한 뒤 판을 읽는다 — 그 기록의 승인본 변경 반영과 겹쳐 옛 판을 가리키는 링크가 재확인 없이 남지 않게
      if (!reference.toId().equals(recordId)) {
        mapper.lockShared(reference.toId());
      }
      Integer toVersion = mapper.latestVersion(reference.toId());
      if (toVersion == null) {
        throw new IllegalStateException("가리키는 기록의 버전이 없다");
      }
      mapper.insert(
          Ids.next(),
          organizationId,
          recordId,
          reference.toId(),
          toVersion,
          reference.linkKind(),
          null,
          null,
          reference.field(),
          version);
    }
  }

  /**
   * 상위 잇기 · 바꾸기 — 둘 다 요구, 출발(하위)이 초안(승인본이 한 번도 없음 — 승인본 계산 뷰와 같은 판정)일 때만, 순환 금지. 프로젝트를 잠근 뒤 부른다.
   */
  private void requireParentAllowed(RecordAccess.Snapshot child, RecordAccess.Snapshot parent) {
    if (!REQUIREMENT.equals(child.kind()) || !REQUIREMENT.equals(parent.kind())) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "상위는 같은 프로젝트의 요구끼리만 잇습니다");
    }
    if (child.approvedVersion() != null) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인본이 있는 요구의 상위는 변경 요청으로 바꿉니다");
    }
    UUID at = parent.id();
    for (int depth = 0; at != null; depth++) {
      if (at.equals(child.id()) || depth > MAX_DEPTH) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "상위 관계가 돌게 됩니다");
      }
      at = mapper.currentParent(at);
    }
  }

  /** 대상 조항 — 상대가 결정이고 그 결정의 지금 판에 그 번호의 조항이 있을 때만 받는다(없는 조항으로 조용히 잇지 않는다) */
  private static void requireClause(RecordAccess.Snapshot to, @Nullable String clause) {
    if (clause == null) {
      return;
    }
    if (!DECISION.equals(to.kind())) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/to_clause", "대상 조항은 결정을 가리킬 때만 고릅니다");
    }
    boolean found =
        to.values().get(CLAUSES) instanceof List<?> lines
            && lines.stream()
                .anyMatch(
                    line -> line instanceof Map<?, ?> map && clause.equals(map.get(CLAUSE_NO)));
    if (!found) {
      throw MlaaException.field(ErrorCode.VALUE_CHECK_FAILED, "/to_clause", "그 결정의 지금 판에 없는 조항입니다");
    }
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

  private static @Nullable String blankToNull(@Nullable String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
