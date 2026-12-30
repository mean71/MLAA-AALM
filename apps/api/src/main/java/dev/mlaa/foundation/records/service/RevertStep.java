package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 이 판으로 되돌리기 단계 — 지난 버전 하나의 내용으로 새 버전을 쌓는다. 옛 내용은 지금 종류 정의와 가리키는 기록 검사를 다시 지난다. 다른 행위로 판정하는 칸이 달라지면
 * 그 행위의 권한도 함께 본다.
 */
final class RevertStep implements WriteStep<Saved> {

  private final RecordMapper mapper;
  private final RecordVisibility visibility;
  private final RecordViews views;
  private final KindRules rules;
  private final VersionWriter versions;
  private final AuthorizationPort permissions;
  private final CurrentAccount current;
  private final RecordRow seen;
  private final RecordRow target;
  private final Map<String, Object> old;
  private final int baseVersion;
  private final int toVersion;
  private final KindDefinition definition;
  private final KindChecks.@Nullable Judged judged;

  private RecordRow latest;
  private KindValidator.@Nullable Validated checked;

  RevertStep(
      RecordMapper mapper,
      RecordVisibility visibility,
      RecordViews views,
      KindRules rules,
      VersionWriter versions,
      AuthorizationPort permissions,
      CurrentAccount current,
      RecordRow seen,
      RecordRow target,
      Map<String, Object> old,
      int baseVersion,
      int toVersion,
      KindDefinition definition,
      KindChecks.@Nullable Judged judged) {
    this.mapper = mapper;
    this.visibility = visibility;
    this.views = views;
    this.rules = rules;
    this.versions = versions;
    this.permissions = permissions;
    this.current = current;
    this.seen = seen;
    this.target = target;
    this.old = old;
    this.baseVersion = baseVersion;
    this.toVersion = toVersion;
    this.definition = definition;
    this.judged = judged;
    this.latest = seen;
  }

  @Override
  public void checkVersion() {
    // 휴지통 판정은 잠근 뒤 값으로 한다
    LockedRecord locked = LockedRecord.lock(mapper, visibility, current, seen.id());
    latest = locked.row();
    locked.requireNotTrashed("휴지통에 있는 기록은 되돌리지 못합니다 — 먼저 휴지통에서 꺼내세요");
    locked.requireSeenVersion(seen.latestVersion());
    locked.requireBase(baseVersion);
    locked.requireNotApproved("승인된 기록은 변경 요청으로만 바꿉니다");
  }

  @Override
  public void validate() {
    UUID recordId = seen.id();
    if (toVersion == latest.latestVersion()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/to_version", "지금 버전입니다 — 지난 버전을 고르세요");
    }
    Map<String, Object> now = views.view(latest, true).fieldValues();
    for (KindDefinition.Field field : definition.fields()) {
      List<String> values = field.values();
      if (!field.key().endsWith(".status") || values == null) {
        continue;
      }
      Object before = old.get(field.key());
      Object present = now.get(field.key());
      if (values.contains("폐기") && "폐기".equals(present)) {
        throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "범위에서 뺀 기록은 복원으로 되돌립니다");
      }
      if (values.contains("폐기") && "폐기".equals(before)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/to_version",
            "범위에서 뺀 버전으로는 되돌리지 않습니다 — 범위에서 빼려면 지우기를 쓰세요");
      }
      if ("승인".equals(before) && !"승인".equals(present)) {
        throw MlaaException.field(
            ErrorCode.VALUE_CHECK_FAILED,
            "/to_version",
            "승인 상태인 버전으로는 되돌리지 않습니다 — 승인은 승인 절차로만 됩니다");
      }
    }
    rules.beforeValues(definition, latest.projectId(), recordId, old);
    KindValidator.Validated values = KindValidator.validate(definition, old);
    if (Objects.equals(target.title(), latest.title())
        && Objects.equals(target.description(), latest.description())
        && Objects.equals(target.gitLink(), latest.gitLink())
        && KindValidator.validate(definition, now).equals(values)) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/to_version", "지금 버전과 내용이 같습니다 — 새 버전을 만들지 않습니다");
    }
    rules.requireRefs(latest.projectId(), definition, values);
    rules.requireKindChecks(current, latest.projectId(), recordId, definition, values);
    if (judged != null) {
      if (current.principalKind() != PrincipalKind.HUMAN_SESSION
          && !permissions.agentCallable(judged.actionId())) {
        throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
      }
      permissions.require(current, judged.actionId(), latest.projectId(), recordId);
    }
    checked = values;
  }

  @Override
  public Saved apply() {
    UUID recordId = seen.id();
    int version = latest.latestVersion() + 1;
    List<LineKey> keys =
        versions.write(
            current,
            latest.projectId(),
            recordId,
            version,
            KindInput.title(target.title()),
            definition,
            Objects.requireNonNull(checked),
            null,
            target.description(),
            target.gitLink());
    return new Saved(recordId, version, keys);
  }

  @Override
  public UUID targetId(Saved result) {
    return result.id();
  }

  @Override
  public Integer baseVersion() {
    return latest.latestVersion();
  }

  @Override
  public Integer newVersion(Saved result) {
    return result.version();
  }

  @Override
  public String auditNote() {
    return "되돌림;되돌린 버전=" + toVersion;
  }

  @Override
  public Class<Saved> resultType() {
    return Saved.class;
  }
}
