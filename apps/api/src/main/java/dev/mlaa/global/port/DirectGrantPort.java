package dev.mlaa.global.port;

import dev.mlaa.global.common.CurrentAccount;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * 계정에 직접 켜는 권한(직접 허용)의 자리 — 계정 발급과 구성원 연결이 부른다. 권한 모듈이 채운다.
 *
 * <p>직접 허용은 역할 할당과 따로, 계정 하나에 행위 하나를 범위와 함께 켠 줄이다. 켜는 사람의 역할 할당 하나가 역할 주기 권한을 갖고, 그 행위를 「남에게 줄 수
 * 있음」에 갖고, 켤 범위를 혼자 덮을 때만 켠다. 직접 허용은 「할 수 있음」만 준다 — 남에게 주는 근거가 되지 못한다.
 */
public interface DirectGrantPort {

  /**
   * 켤 행위 하나.
   *
   * @param actionId 행위 — 「직접 켤 수 있음」인 것만
   * @param scopeKind 조직 · 프로젝트
   * @param projectId 프로젝트 범위일 때
   */
  record Wanted(String actionId, String scopeKind, @Nullable UUID projectId) {}

  /**
   * 계정 발급에 실린 직접 허용 한 줄 — 있는 계정에 켜는 것과 같은 검사를 거치고, 같은 패스키 다시 확인은 받지 않는다. 계정을 만든 같은 트랜잭션에서 부른다 —
   * 하나라도 거부되면 계정도 만들어지지 않는다. 줄마다 감사 한 줄을 남긴다.
   *
   * @param fieldPath 요청 본문에서 이 줄의 자리(칸 오류의 경로)
   * @return 만든 직접 허용
   */
  UUID grantOnIssue(CurrentAccount current, UUID accountId, Wanted wanted, String fieldPath);

  /** 그 계정의 끄지 않은 직접 허용을 지금 계정이 모두 켤 수 있는가 — 다시 연결의 상한 검사(밖이면 그 권한을 사람에게 넘겨주는 길이 된다) */
  boolean allGrantable(CurrentAccount current, UUID accountId);
}
