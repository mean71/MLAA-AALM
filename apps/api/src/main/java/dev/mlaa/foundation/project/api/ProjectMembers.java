package dev.mlaa.foundation.project.api;

import dev.mlaa.global.common.CurrentAccount;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 다른 모듈이 프로젝트 구성원을 읽는 자리 — 화면의 구성원 목록과 같은 연산 · 같은 판정이다. 메일 · 연락처는 싣지 않는다. */
public interface ProjectMembers {

  /**
   * 구성원 목록의 한 줄 — 역할 할당 하나.
   *
   * @param memberId 구성원 — 구성원과 이어지지 않은 계정이면 null
   * @param name 구성원 이름
   * @param roleId 역할
   */
  record Assigned(@Nullable UUID memberId, @Nullable String name, UUID roleId) {}

  /** 프로젝트를 볼 수 있는 사람의 역할 할당 줄들 */
  List<Assigned> assigned(CurrentAccount current, UUID projectId);
}
