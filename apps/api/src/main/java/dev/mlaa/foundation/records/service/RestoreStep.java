package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 복원 단계 — 휴지통의 기록은 버전을 더하지 않고 꺼내고, 범위에서 뺀(폐기) 기록은 폐기 앞 상태로 되돌린 새 버전을 만든다. 휴지통에서 꺼낼 때 막는 것은 셋뿐이다 — 값
 * 묶음의 머리 참조 칸이 가리키는 기록, 딸린 줄이 휴지통 검사를 받는 칸으로 가리키는 기록, 휴지통 넣기가 세어 막는 짝(KindChecks.trashGuardedBy)의
 * 상대로 이은 링크가 휴지통에 있을 때. 그 밖의 링크(서로 손으로 이은 휴지통 기록 둘 같은 것)는 막지 않는다.
 */
final class RestoreStep implements WriteStep<Moved> {

  private final RecordMapper mapper;
  private final RecordVisibility visibility;
  private final RecordViews views;
  private final KindRules rules;
  private final VersionWriter versions;
  private final CurrentAccount current;
  private final RecordRow seen;
  private final int baseVersion;
  private final KindDefinition definition;

  private RecordRow latest;
  private boolean untrash;
  private KindValidator.@Nullable Validated restored;

  RestoreStep(
      RecordMapper mapper,
      RecordVisibility visibility,
      RecordViews views,
      KindRules rules,
      VersionWriter versions,
      CurrentAccount current,
      RecordRow seen,
      int baseVersion,
      KindDefinition definition) {
    this.mapper = mapper;
    this.visibility = visibility;
    this.views = views;
    this.rules = rules;
    this.versions = versions;
    this.current = current;
    this.seen = seen;
    this.baseVersion = baseVersion;
    this.definition = definition;
    this.latest = seen;
  }

  @Override
  public void checkVersion() {
    LockedRecord locked = LockedRecord.lock(mapper, visibility, current, seen.id());
    latest = locked.row();
    locked.requireBase(baseVersion);
  }

  @Override
  public void validate() {
    UUID recordId = seen.id();
    Map<String, Object> values = views.view(latest, KindRules.hasLines(definition)).fieldValues();
    if (latest.trashedAt() != null) {
      untrash = true;
      KindValidator.Validated kept = KindValidator.validate(definition, values);
      rules.requireRefsLocked(latest.projectId(), definition, kept);
      // 딸린 줄이 휴지통 검사를 받는 칸으로 가리키는 대상은 전부 공유 잠금 — 아래 종류 검사가 잠근 뒤 값으로 본다
      rules.lockLineTargets(definition, kept);
      // 꺼내면 이 기록이 이은 링크도 다시 산다 — 휴지통 넣기가 세어 막는 짝의 상대만 공유 잠금으로 잡으며 휴지통에 없음을 본다
      List<String> guarded = rules.guardedKinds(latest.kind());
      for (UUID target :
          guarded.isEmpty() ? List.<UUID>of() : mapper.openLinkTargets(recordId, guarded)) {
        if (mapper.liveForShare(target) == null) {
          throw new MlaaException(
              ErrorCode.VALUE_CHECK_FAILED,
              "휴지통에 있는 기록으로 이은 링크가 있어 꺼내지 못합니다 — 그 링크를 끊거나 상대를 먼저 꺼내세요");
        }
      }
      rules.requireKindChecks(current, latest.projectId(), recordId, definition, kept);
      return;
    }
    String status = KindRules.statusField(definition);
    if (!"폐기".equals(values.get(status))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 있거나 범위에서 뺀 기록만 복원합니다");
    }
    Integer approved = latest.approvedVersion();
    if (approved != null && approved == latest.latestVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 복원합니다");
    }
    String before = mapper.lastStatusBeforeDiscard(recordId, status);
    values.put(status, before == null ? KindRules.firstNotDiscarded(definition, status) : before);
    restored = KindValidator.validate(definition, values);
    rules.requireRefs(latest.projectId(), definition, restored);
    rules.requireKindChecks(current, latest.projectId(), recordId, definition, restored);
  }

  @Override
  public Moved apply() {
    UUID recordId = seen.id();
    if (untrash) {
      if (mapper.untrash(recordId) != 1) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "휴지통에 없는 기록입니다");
      }
      return new Moved(recordId, latest.latestVersion());
    }
    int version = latest.latestVersion() + 1;
    versions.write(
        current,
        latest.projectId(),
        recordId,
        version,
        KindInput.title(latest.title()),
        definition,
        Objects.requireNonNull(restored),
        null,
        latest.description(),
        latest.gitLink());
    return new Moved(recordId, version);
  }

  @Override
  public UUID targetId(Moved result) {
    return result.id();
  }

  @Override
  public Integer baseVersion() {
    return latest.latestVersion();
  }

  @Override
  public @Nullable Integer newVersion(Moved result) {
    return untrash ? null : result.version();
  }

  @Override
  public @Nullable String auditNote() {
    return untrash ? "휴지통에서 꺼냄" : null;
  }

  @Override
  public Class<Moved> resultType() {
    return Moved.class;
  }
}
