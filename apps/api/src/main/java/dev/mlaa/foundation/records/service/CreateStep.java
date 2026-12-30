package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.api.WriteStep;
import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.domain.KindRule;
import dev.mlaa.foundation.records.dto.RecordDtos.LineKey;
import dev.mlaa.foundation.records.dto.RecordDtos.RecordCreate;
import dev.mlaa.foundation.records.dto.RecordDtos.Saved;
import dev.mlaa.foundation.records.mapper.RecordMapper;
import dev.mlaa.global.common.CurrentAccount;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.Ids;
import dev.mlaa.global.common.MlaaException;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DuplicateKeyException;

/** 만들기 단계 — 새 기록에는 비교할 앞 버전이 없다. 번호는 적용 때 매긴다 */
final class CreateStep implements WriteStep<Saved> {

  private static final Duration CLIENT_ID_SKEW = Duration.ofDays(1);

  private final RecordMapper mapper;
  private final KindInput input;
  private final KindRules rules;
  private final VersionWriter versions;
  private final Clock clock;
  private final CurrentAccount current;
  private final UUID projectId;
  private final RecordCreate request;
  private final KindDefinition definition;
  private final KindRule rule;

  private String checkedTitle;
  private KindValidator.Validated checkedValues;
  private @Nullable Map<String, Object> givenValues;
  private UUID id;

  CreateStep(
      RecordMapper mapper,
      KindInput input,
      KindRules rules,
      VersionWriter versions,
      Clock clock,
      CurrentAccount current,
      UUID projectId,
      RecordCreate request,
      KindDefinition definition,
      KindRule rule) {
    this.mapper = mapper;
    this.input = input;
    this.rules = rules;
    this.versions = versions;
    this.clock = clock;
    this.current = current;
    this.projectId = projectId;
    this.request = request;
    this.definition = definition;
    this.rule = rule;
  }

  @Override
  public void validate() {
    checkedTitle = KindInput.title(request.title());
    givenValues = input.forCreate(definition, request.fieldValues());
    checkedValues = KindValidator.validate(definition, givenValues);
    rules.requireRefs(projectId, definition, checkedValues);
    rules.requireKindChecks(current, projectId, null, definition, checkedValues);
    id = newId(request.id());
  }

  /**
   * 프로젝트 준비의 씨앗 기록 — 만들기 단계와 같은 몸(입력 준비 · 정의 검증 · 가리키는 칸 · 종류 검사 · 번호 · 버전 쓰기). 쓰기 틀 밖에서 부르는 쪽의
   * 트랜잭션 · 권한 · 감사 안에서 돈다
   */
  static UUID seed(
      RecordMapper mapper,
      KindInput input,
      KindRules rules,
      VersionWriter versions,
      Clock clock,
      CurrentAccount current,
      UUID projectId,
      KindDefinition definition,
      KindRule rule) {
    KindDefinition.ProjectSeed seed = definition.projectSeed();
    if (seed == null) {
      throw new IllegalStateException("프로젝트 씨앗이 없는 종류다 — " + definition.kind());
    }
    CreateStep step =
        new CreateStep(
            mapper,
            input,
            rules,
            versions,
            clock,
            current,
            projectId,
            new RecordCreate(null, definition.kind(), seed.title(), seed.values()),
            definition,
            rule);
    step.validate();
    return step.apply().id();
  }

  @Override
  public void checkVersion() {
    // 새 기록에는 비교할 앞 버전이 없다.
  }

  @Override
  public Saved apply() {
    Integer number = mapper.takeNumber(projectId, request.kind());
    if (number == null) {
      throw new IllegalStateException("번호 발급 줄이 없다 — " + request.kind());
    }
    String no = rule.prefix() + String.format("%0" + Math.max(rule.digits(), 1) + "d", number);
    Map<String, Object> numbered = input.filled(definition, givenValues, no);
    if (numbered != null) {
      checkedValues = KindValidator.validate(definition, numbered);
    }
    try {
      mapper.insertRecord(id, current.organizationId(), request.kind(), projectId, no);
    } catch (DuplicateKeyException e) {
      // 요청이 준 ID가 이미 쓰였다
      throw new MlaaException(ErrorCode.ID_UNAVAILABLE);
    }
    List<LineKey> keys =
        versions.write(
            current,
            projectId,
            id,
            1,
            checkedTitle,
            definition,
            checkedValues,
            null,
            KindInput.blankToNull(request.description()),
            null);
    return new Saved(id, 1, keys);
  }

  @Override
  public UUID targetId(Saved result) {
    return result.id();
  }

  @Override
  public Integer newVersion(Saved result) {
    return result.version();
  }

  @Override
  public Class<Saved> resultType() {
    return Saved.class;
  }

  /** 화면이 정한 ID는 시각이 앞에 든 꼴(v7)이고 그 시각이 지금에서 하루 안이어야 한다 */
  private UUID newId(@Nullable UUID requested) {
    if (requested == null) {
      return Ids.next();
    }
    long millis = requested.getMostSignificantBits() >>> 16;
    long skew = Math.abs(clock.millis() - millis);
    if (requested.version() != 7 || skew > CLIENT_ID_SKEW.toMillis()) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, "새 기록의 ID가 맞는 꼴이 아닙니다");
    }
    return requested;
  }
}
