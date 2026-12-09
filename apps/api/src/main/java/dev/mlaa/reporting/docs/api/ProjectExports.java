package dev.mlaa.reporting.docs.api;

import dev.mlaa.global.common.CurrentAccount;
import java.io.OutputStream;
import java.util.UUID;
import java.util.function.Supplier;

/** 프로젝트 전체 내보내기 — 읽을 수 있는 자료를 JSON 한 파일로 흘려보낸다 */
public interface ProjectExports {

  /**
   * 한 프로젝트의 자료를 쓴다. 권한 · 상한 판정은 첫 바이트를 쓰기 전에 끝나고, 거절이면 sink를 부르지 않는다.
   *
   * @param sink 판정을 통과한 뒤에만 불러 쓸 곳을 얻는다
   */
  void export(CurrentAccount current, UUID projectId, Supplier<OutputStream> sink);
}
