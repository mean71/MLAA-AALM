package dev.mlaa.alm.planning.work.service;

import dev.mlaa.alm.planning.work.mapper.AssignmentMapper;
import dev.mlaa.global.port.AuthorizationPort;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 담당 구성원이 그 프로젝트의 작업을 고칠 수 있는가 — 저장하지 않고 계산한다. 담당은 권한을 주지 않으므로, 담당인데 고칠 수 없는 사람이 생길 수 있고 화면이 그것을
 * 알린다.
 *
 * <p>구성원에 이어진 작업 계정 가운데 하나라도 작업 쓰기 행위를 할 수 있으면 참. 이어진 계정이 없으면 거짓. 한 쪽에 나오는 담당 구성원마다 한 번만 판정한다.
 */
@Component
class AssigneeEditRights {

  /** 작업 종류의 쓰기 행위 */
  private static final String WRITE = "P-TASK";

  private final AssignmentMapper mapper;
  private final AuthorizationPort permissions;

  AssigneeEditRights(AssignmentMapper mapper, AuthorizationPort permissions) {
    this.mapper = mapper;
    this.permissions = permissions;
  }

  /** 구성원마다의 판정 — 부르는 쪽이 조직 맥락을 건 트랜잭션 안이어야 한다 */
  Map<UUID, Boolean> of(UUID projectId, Collection<UUID> memberIds) {
    Map<UUID, Boolean> rights = new HashMap<>();
    for (UUID memberId : memberIds) {
      rights.computeIfAbsent(memberId, id -> canEdit(projectId, id));
    }
    return rights;
  }

  boolean canEdit(UUID projectId, UUID memberId) {
    for (UUID accountId : mapper.workAccounts(memberId)) {
      if (permissions.allowedFor(accountId, WRITE, projectId)) {
        return true;
      }
    }
    return false;
  }
}
