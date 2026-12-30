package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.FieldChanges;
import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.domain.RecordRow;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordUpdate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.foundation.records.spi.KindChecks;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.common.PrincipalKind;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/** 고치기 단계 — 값 묶음 통째로나 칸 경로 변경으로. 종류가 다른 행위로 판정한 고치기는 그 행위의 조건을 더 본다 */
final class EditStep implements WriteStep<Saved> {

  /** Git 링크는 웹 주소만(DB 검사와 같은 식) */
  private static final Pattern GIT_LINK = Pattern.compile("^https?://.*", Pattern.DOTALL);

  private final RecordMapper mapper;
  private final RecordVisibility visibility;
  private final RecordViews views;
  private final KindInput input;
  private final KindRules rules;
  private final VersionWriter versions;
  private final AuthorizationPort permissions;
  private final CurrentAccount current;
  private final RecordRow seen;
  private final RecordUpdate request;
  private final @Nullable List<FieldChanges.Change> changes;
  private final KindDefinition definition;
  private final KindRule rule;
  private final KindChecks.@Nullable Judged judged;
  private final String action;

  private RecordRow latest;
  private String checkedTitle;
  private KindValidator.Validated checkedValues;
  private @Nullable String checkedDescription;
  private @Nullable String checkedGitLink;

  EditStep(
      RecordMapper mapper,
      RecordVisibility visibility,
      RecordViews views,
      KindInput input,
      KindRules rules,
      VersionWriter versions,
      AuthorizationPort permissions,
      CurrentAccount current,
      RecordRow seen,
      RecordUpdate request,
      @Nullable List<FieldChanges.Change> changes,
      KindDefinition definition,
      KindRule rule,
      KindChecks.@Nullable Judged judged,
      String action) {
    this.mapper = mapper;
    this.visibility = visibility;
    this.views = views;
    this.input = input;
    this.rules = rules;
    this.versions = versions;
    this.permissions = permissions;
    this.current = current;
    this.seen = seen;
    this.request = request;
    this.changes = changes;
    this.definition = definition;
    this.rule = rule;
    this.judged = judged;
    this.action = action;
    this.latest = seen;
  }

  @Override
  public void validate() {
    UUID recordId = latest.id();
    String givenTitle = request.title() == null ? latest.title() : request.title();
    Map<String, Object> given =
        request.fieldValues() == null
            ? views.view(latest, true).fieldValues()
            : request.fieldValues();
    Map<String, Object> base = given;
    if (changes != null) {
      // 칸 경로 변경 — 잠근 지금 값에 얹는다(변경 요청과 같은 꼴)
      FieldChanges.Applied applied =
          FieldChanges.apply(givenTitle, given, FieldChanges.keyed(changes));
      givenTitle = applied.title();
      given = applied.values();
    }
    checkedTitle = KindInput.title(givenTitle);
    if (changes != null) {
      input.forChangesUpdate(definition, given, base);
    }
    if (request.fieldValues() != null) {
      given =
          input.forValuesUpdate(
              definition, request.fieldValues(), () -> views.view(latest, false).fieldValues());
    }
    rules.beforeValues(definition, latest.projectId(), recordId, given);
    checkedValues = KindValidator.validate(definition, given);
    rules.requireRefs(latest.projectId(), definition, checkedValues);
    rules.requireKindChecks(current, latest.projectId(), recordId, definition, checkedValues);
    // 생략 = 그대로, null = 비움
    checkedDescription =
        KindInput.optionalText(request.description(), latest.description(), "/description", 20000);
    checkedGitLink = KindInput.optionalText(request.gitLink(), latest.gitLink(), "/git_link", 2048);
    if (checkedGitLink != null && !GIT_LINK.matcher(checkedGitLink).matches()) {
      throw MlaaException.field(
          ErrorCode.VALUE_CHECK_FAILED, "/git_link", "http:// 또는 https:// 주소여야 합니다");
    }
    if (judged != null) {
      requireJudged(judged);
    }
  }

  // 다른 행위로 판정한 고치기 — 에이전트가 부를 수 없는 행위면 연결에서는 거부하고, 그 행위의 칸 밖을 바꾸면 쓰기 권한도 본다
  private void requireJudged(KindChecks.Judged other) {
    if (current.principalKind() != PrincipalKind.HUMAN_SESSION
        && !permissions.agentCallable(action)) {
      throw new MlaaException(ErrorCode.ACTION_NOT_PERMITTED);
    }
    Map<String, Object> kept = new LinkedHashMap<>(views.view(latest, true).fieldValues());
    other.fields().forEach(key -> kept.put(key, checkedValues.scalars().get(key)));
    boolean more =
        !Objects.equals(checkedTitle, latest.title())
            || !Objects.equals(checkedDescription, latest.description())
            || !Objects.equals(checkedGitLink, latest.gitLink())
            || !KindValidator.validate(definition, kept).equals(checkedValues);
    if (more) {
      permissions.require(current, rule.action(), latest.projectId(), latest.id());
    }
  }

  @Override
  public void checkVersion() {
    // 줄 ID와 생략된 칸은 잠근 최신 기록에서 읽는다. 휴지통 판정도 잠근 뒤 값으로 한다 — 그사이 옮기거나 꺼낸 것을 본다
    LockedRecord locked = LockedRecord.lock(mapper, visibility, current, seen.id());
    latest = locked.row();
    locked.requireNotTrashed("휴지통에 있는 기록은 고치지 못합니다");
    locked.requireSeenVersion(seen.latestVersion());
    locked.requireBase(request.baseVersion());
    locked.requireNotApproved("승인된 기록은 변경 요청으로만 바꿉니다");
  }

  @Override
  public Saved apply() {
    int version = latest.latestVersion() + 1;
    List<LineKey> keys =
        versions.write(
            current,
            latest.projectId(),
            latest.id(),
            version,
            checkedTitle,
            definition,
            checkedValues,
            null,
            checkedDescription,
            checkedGitLink);
    return new Saved(latest.id(), version, keys);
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
  public Class<Saved> resultType() {
    return Saved.class;
  }
}
