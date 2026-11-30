package dev.mlaa.foundation.project.service;

import dev.mlaa.foundation.project.mapper.ProjectMapper;
import dev.mlaa.global.port.ProjectLockPort;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 프로젝트 줄 잠금(FOR NO KEY UPDATE) — 다른 모듈은 이 포트로만 잠근다 */
@Service
class ProjectLockService implements ProjectLockPort {

  private final ProjectMapper mapper;

  ProjectLockService(ProjectMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  @Transactional(propagation = Propagation.MANDATORY)
  public void lock(UUID projectId) {
    mapper.lockForStructure(projectId);
  }
}
