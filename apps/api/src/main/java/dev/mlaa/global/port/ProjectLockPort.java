package dev.mlaa.global.port;

import java.util.UUID;

/**
 * 프로젝트 단위 구조 쓰기의 잠금 — 프로젝트 안의 여러 기록을 함께 보고 판정하는 쓰기(상위 요구의 순환 검사 등)가 먼저 잡는다.
 *
 * <p>잠금 차례: 조직 → 프로젝트 → 기록(ID 오름) → 딸린 줄. 다른 트랜잭션의 외래 키 검사를 막지 않는 잠금이다. 구현은 프로젝트 모듈이 한다.
 */
public interface ProjectLockPort {

  /** 그 프로젝트 줄을 이 트랜잭션이 끝날 때까지 잠근다. 업무 트랜잭션 안에서 부른다 */
  void lock(UUID projectId);
}
