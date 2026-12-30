package architecture.fixture.seed;

import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;

/** 프로젝트 모듈 밖에서 씨앗을 부르는 표본 — 경계 시험이 거부해야 한다 */
public final class SeedCall {
  private SeedCall() {}

  public static void seed(RecordAccess records, CurrentAccount current, UUID projectId) {
    records.prepareProject(current, projectId);
  }
}
