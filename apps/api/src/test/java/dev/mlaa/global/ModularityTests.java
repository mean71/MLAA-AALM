package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.importer.ClassFileImporter;
import dev.mlaa.MlaaApplication;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.docs.Documenter;

/** 모듈 경계 시험 — 설계 데이터(모듈 표)와 코드에서 읽은 모듈이 어긋나면 실패한다. */
class ModularityTests {

  static final ApplicationModules MODULES = ApplicationModules.of(MlaaApplication.class);

  /** 지금 자리를 연 모듈의 ID(둥지 포함) — 설계 데이터에서 옮김. 묶음 패키지(foundation·alm 등)는 모듈이 아니다. */
  static final List<String> EXPECTED =
      List.of(
          "account",
          "agent",
          "agent.mcp",
          "approval",
          "audit",
          "auth",
          "budget",
          "changerequest",
          "dashboard",
          "design",
          "design.architecture",
          "design.data",
          "design.detailed",
          "design.screen",
          "docs",
          "events",
          "files",
          "global",
          "group",
          "integration",
          "integration.github",
          "notification",
          "operator",
          "ops",
          "permission",
          "planning",
          "planning.decision",
          "planning.requirement",
          "planning.work",
          "project",
          "records",
          "usage",
          "vcs",
          "verification");

  @Test
  void 경계_규칙을_지킨다() {
    MODULES.verify(); // 순환 없음 · 남의 내부 접근 없음 · allowedDependencies 밖 의존 없음
  }

  @Test
  void 코드의_모듈이_설계_데이터와_같다() {
    assertThat(
            MODULES.stream()
                .map(ApplicationModule::getIdentifier)
                .map(Object::toString)
                .sorted()
                .toList())
        .containsExactlyElementsOf(EXPECTED);
  }

  /** 규칙 데이터만 내는 모듈에는 손으로 쓴 형식이 없다 — package-info만. */
  @Test
  void 데이터만_내는_모듈에_손_코드가_없다() {
    var classes = new ClassFileImporter().importPackages("dev.mlaa.alm.ops");
    assertThat(
            classes.stream()
                .map(c -> c.getSimpleName())
                .filter(n -> !n.equals("package-info"))
                .toList())
        .isEmpty();
  }

  @Test
  void 모듈_그림과_캔버스를_쓴다() {
    new Documenter(MODULES)
        .writeModulesAsPlantUml()
        .writeIndividualModulesAsPlantUml()
        .writeModuleCanvases();
  }
}
