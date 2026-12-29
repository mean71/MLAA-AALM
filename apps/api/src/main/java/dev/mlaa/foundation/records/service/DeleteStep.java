package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.Moved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 지우기 단계 — 승인된 적이 없는 기록은 버전을 더하지 않고 휴지통으로 옮기고, 승인된 적이 있는 기록은 상태 「폐기」의 새 버전을 만든다(범위에서 빼기). */
final class DeleteStep implements WriteStep<Moved> {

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
  private boolean trash;
  private KindValidator.@Nullable Validated discarded;

  DeleteStep(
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
    locked.requireNotTrashed("이미 휴지통에 있는 기록입니다");
    locked.requireBase(baseVersion);
  }

  @Override
  public void validate() {
    UUID recordId = seen.id();
    if (mapper.isCommonArea(recordId)) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "공통 기능 영역은 지우지 못합니다");
    }
    Integer approved = latest.approvedVersion();
    if (approved == null) {
      // 요구가 가리키는 기능 영역은 휴지통에 넣지 못한다 — 가리키는 요구를 먼저 옮기거나 풀어야 한다
      String pointingKind = KindRules.pointingKind(latest.kind());
      if (pointingKind != null) {
        int pointing =
            mapper.countReferrersOfKind(recordId, latest.projectId(), null, pointingKind);
        if (pointing > 0) {
          throw new MlaaException(
              ErrorCode.VALUE_CHECK_FAILED,
              "이 기능 영역을 가리키는 요구 "
                  + pointing
                  + "건이 있어 휴지통에 넣지 못합니다 — 그 요구를 다른 기능 영역으로 옮기거나 휴지통에 넣은 뒤 다시 하세요");
        }
      }
      trash = true;
      return;
    }
    if (approved == latest.latestVersion()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "승인된 기록은 변경 요청으로만 범위에서 뺍니다");
    }
    String status = KindRules.statusField(definition);
    Map<String, Object> values = views.view(latest, KindRules.hasLines(definition)).fieldValues();
    if ("폐기".equals(values.get(status))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 범위에서 뺀 기록입니다");
    }
    values.put(status, "폐기");
    discarded = KindValidator.validate(definition, values);
    rules.requireRefs(latest.projectId(), definition, discarded);
    rules.requireKindChecks(current, latest.projectId(), recordId, definition, discarded);
  }

  @Override
  public Moved apply() {
    UUID recordId = seen.id();
    if (trash) {
      if (mapper.trash(recordId, current.accountId()) != 1) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "이미 휴지통에 있는 기록입니다");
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
        Objects.requireNonNull(discarded),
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
    return trash ? null : result.version();
  }

  @Override
  public @Nullable String auditNote() {
    return trash ? "휴지통으로" : null;
  }

  @Override
  public Class<Moved> resultType() {
    return Moved.class;
  }
}
