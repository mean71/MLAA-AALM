package dev.mlaa.foundation.project.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** 프로젝트의 고정 연결을 읽는 자리 — 다른 모듈이 프로젝트 표를 직접 읽지 않게 */
public interface ProjectReads {

  /** 이 프로젝트의 공통 기능 영역 기록(없으면 null) */
  @Nullable UUID commonAreaId(UUID projectId);
}
