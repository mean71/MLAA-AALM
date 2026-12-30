package dev.mlaa.foundation.project.service;

import dev.mlaa.foundation.project.api.ProjectReads;
import dev.mlaa.foundation.project.mapper.ProjectMapper;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * 프로젝트 읽기 면 — 프로젝트 매퍼만 받는다. 프로젝트 서비스가 구현하면 프로젝트 서비스 → 기록 엔진 → 종류 훅 → 프로젝트 서비스의 생성자 순환이 생겨 따로 둔다.
 */
@Service
class ProjectReadService implements ProjectReads {

  private final ProjectMapper mapper;

  ProjectReadService(ProjectMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public @Nullable UUID commonAreaId(UUID projectId) {
    return mapper.commonAreaId(projectId);
  }
}
