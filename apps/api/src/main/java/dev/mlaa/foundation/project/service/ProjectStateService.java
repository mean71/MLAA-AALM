package dev.mlaa.foundation.project.service;

import dev.mlaa.foundation.project.mapper.ProjectMapper;
import dev.mlaa.global.common.ErrorCode;
import dev.mlaa.global.common.MlaaException;
import dev.mlaa.global.port.ProjectStatePort;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 보관한 프로젝트의 쓰기 거부 — 판정하는 곳은 여기 하나다.
 *
 * <p>쓰기는 프로젝트 줄을 FOR KEY SHARE로 읽고, 보관 바꾸기는 FOR UPDATE로 잡는다 — 진행 중인 쓰기가 끝난 뒤에 보관이 되고, 보관이 끝난 뒤의 쓰기는
 * 보관을 본다. 프로젝트 구조 잠금(FOR NO KEY UPDATE)과는 겹치지 않는다.
 */
@Service
class ProjectStateService implements ProjectStatePort {

  static final String ARCHIVED = "보관한 프로젝트는 읽기만 됩니다 — 프로젝트 설정에서 보관을 풀면 다시 쓸 수 있습니다";

  private final ProjectMapper mapper;

  ProjectStateService(ProjectMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean archived(UUID projectId) {
    return Boolean.TRUE.equals(mapper.archived(projectId));
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void requireWritable(UUID projectId) {
    if (Boolean.TRUE.equals(mapper.archivedForWrite(projectId))) {
      throw new MlaaException(ErrorCode.VALUE_CHECK_FAILED, ARCHIVED);
    }
  }
}
