// 모듈 목록 — 설계 데이터(모듈 표)에서 옮김. 모듈을 더하거나 뺄 때는 설계 데이터를 먼저 고친다
package dev.mlaa.global;

import java.util.List;
import org.springframework.modulith.core.ApplicationModuleSourceFactory;

/** 묶음 패키지(foundation·alm 등) 아래의 모듈을 Spring Modulith에 알린다. */
public class MlaaModuleSources implements ApplicationModuleSourceFactory {

  @Override
  public List<String> getModuleBasePackages() {
    return List.of(
        "dev.mlaa.admin.operator",
        "dev.mlaa.admin.usage",
        "dev.mlaa.agent",
        "dev.mlaa.alm.budget",
        "dev.mlaa.alm.design",
        "dev.mlaa.alm.ops",
        "dev.mlaa.alm.planning",
        "dev.mlaa.alm.vcs",
        "dev.mlaa.alm.verification",
        "dev.mlaa.foundation.account",
        "dev.mlaa.foundation.approval",
        "dev.mlaa.foundation.audit",
        "dev.mlaa.foundation.auth",
        "dev.mlaa.foundation.changerequest",
        "dev.mlaa.foundation.events",
        "dev.mlaa.foundation.files",
        "dev.mlaa.foundation.group",
        "dev.mlaa.foundation.notification",
        "dev.mlaa.foundation.permission",
        "dev.mlaa.foundation.project",
        "dev.mlaa.foundation.records",
        "dev.mlaa.global",
        "dev.mlaa.integration",
        "dev.mlaa.reporting.dashboard",
        "dev.mlaa.reporting.docs");
  }
}
