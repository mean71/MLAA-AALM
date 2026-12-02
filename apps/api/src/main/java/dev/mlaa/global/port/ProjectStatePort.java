package dev.mlaa.global.port;

import java.util.UUID;

/**
 * 프로젝트의 쓰기 가능 상태 — 보관한 프로젝트는 읽기만 된다. 판정은 프로젝트 모듈 한 곳이 하고, 프로젝트 안의 기록을 바꾸는 쓰기는 모두 그 앞에서 이 포트를 부른다.
 *
 * <p>보관 풀기 · 감사 쓰기는 부르지 않는다. 업무 트랜잭션 안에서 부른다(조직 맥락이 걸려 있어야 한다).
 */
public interface ProjectStatePort {

  /** 보관한 프로젝트인가 — 없는 프로젝트는 거짓 */
  boolean archived(UUID projectId);

  /** 보관한 프로젝트면 422로 거부한다. 판정한 줄은 이 트랜잭션이 끝날 때까지 보관 바꾸기와 겹치지 않게 잡아 둔다(보관이 끝난 뒤 들어온 쓰기는 보관을 본다). */
  void requireWritable(UUID projectId);
}
