package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 업무 쓰기와 같은 트랜잭션에서 승인의 결박을 확인하고 한 번 소비한다. */
public interface ConfirmationPort {
  void consume(
      CurrentAccount current,
      @Nullable UUID approvalId,
      String actionId,
      String targetKind,
      @Nullable UUID targetId,
      int targetVersion,
      @Nullable UUID projectId,
      Map<String, Object> inputs,
      String requestKey);
}
