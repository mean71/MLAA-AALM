package dev.mlaa.alm.planning.decision.service;

import dev.mlaa.foundation.records.spi.KindChecks;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 결정 고유의 규칙 — 반려는 채택과 같은 사람의 일이라 승인 행위로 판정한다(결정을 쓸 권한만으로는 반려하지 못한다). */
@Component
class DecisionChecks implements KindChecks {

  private static final String APPROVE = "P-BASELINE-CHANGE";
  private static final String STATUS = "dec.status";
  private static final String REJECTED = "반려";

  @Override
  public String kind() {
    return "결정";
  }

  @Override
  public void check(UUID projectId, @Nullable UUID recordId, Map<String, Object> values) {}

  @Override
  public @Nullable Judged judgedAs(Map<String, Object> before, Map<String, Object> after) {
    boolean rejecting = REJECTED.equals(after.get(STATUS)) && !REJECTED.equals(before.get(STATUS));
    return rejecting ? new Judged(APPROVE, Set.of(STATUS)) : null;
  }
}
