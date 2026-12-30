package architecture.fixture.seed;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;

/** 프로젝트 모듈 밖에서 씨앗을 메서드 참조로 넘기는 표본 — 경계 시험이 거부해야 한다 */
public final class SeedReference {
  private SeedReference() {}

  public static BiFunction<CurrentAccount, UUID, Map<String, UUID>> seed(RecordAccess records) {
    return records::prepareProject;
  }
}
