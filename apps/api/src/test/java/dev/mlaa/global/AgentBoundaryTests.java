package dev.mlaa.global;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 에이전트 묶음 안쪽 경계 시험. 모듈 사이 의존은 ModularityTests가 본다. 바깥 라이브러리의 패키지 이름은 그 의존성을 넣을 때 실제 이름으로 맞춘다. */
class AgentBoundaryTests {

  static final JavaClasses CLASSES = new ClassFileImporter().importPackages("dev.mlaa");

  /** 권장 데이터 — 손 코드 없음, 공통 핵심 spi만 */
  static final String GUIDE = "dev.mlaa.agent.guide";

  static final String[] CORE_SPI = {"dev.mlaa.agent.spi.."};

  /** 에이전트가 의존하는 기반·업무 모듈(공통 바탕 빼고) — 어댑터는 이곳을 직접 부르지 않는다(허용 입구만) */
  static final String[] BASE_MODULES = {
    "dev.mlaa.foundation.audit..",
    "dev.mlaa.foundation.records..",
    "dev.mlaa.foundation.changerequest..",
    "dev.mlaa.foundation.events..",
    "dev.mlaa.foundation.project..",
    "dev.mlaa.foundation.auth..",
    "dev.mlaa.foundation.permission..",
    "dev.mlaa.alm.planning..",
    "dev.mlaa.alm.design..",
    "dev.mlaa.alm.verification..",
    "dev.mlaa.alm.budget..",
    "dev.mlaa.alm.vcs..",
    "dev.mlaa.alm.deploy..",
    "dev.mlaa.alm.ops..",
    "dev.mlaa.reporting.dashboard.."
  };

  static final String[] MCP_LIBRARY = {"io.modelcontextprotocol..", "org.springframework.ai.mcp.."};
  static final String[] MODEL_CLIENT = {
    "org.springframework.ai.chat.client..",
    "org.springframework.ai.chat.model..",
    "com.anthropic..",
    "com.openai.."
  };
  static final String[] SCHEDULER = {
    "org.springframework.scheduling..", "org.quartz..", "org.jobrunr..", "net.javacrumbs.shedlock.."
  };
  static final String[] STATE_MACHINE = {
    "org.springframework.statemachine..",
    "com.github.oxo42.stateless4j..",
    "org.squirrelframework.."
  };

  /** 어댑터 agent.mcp는 공통 핵심(관문)만 부른다. 허용 입구: auth의 token */
  @Test
  void 어댑터_mcp는_공통_핵심만_부른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa.agent.mcp..")
        .should()
        .dependOnClassesThat(
            resideInAnyPackage(BASE_MODULES)
                .and(not(resideInAnyPackage("dev.mlaa.foundation.auth.token.."))))
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** guide는 코드 없이 공통 핵심 spi만. 권장은 resources/agent/[능력]/ 데이터 */
  @Test
  void guide는_코드_없이_공통_핵심_spi만() {
    assertThat(
            CLASSES.stream()
                .filter(k ->
                    k.getPackageName().equals(GUIDE) || k.getPackageName().startsWith(GUIDE + "."))
                .map(k -> k.getSimpleName())
                .filter(n -> !n.equals("package-info"))
                .toList())
        .isEmpty();
    classes()
        .that()
        .resideInAPackage(GUIDE + "..")
        .and()
        .doNotHaveSimpleName("package-info")
        .should()
        .onlyDependOnClassesThat()
        .resideInAnyPackage(GUIDE + "..", CORE_SPI[0], "java..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** MCP 라이브러리 import는 MCP 입구만 — 입구 쪽에는 실제로 쓰는 코드가 있어야 한다(빈 규칙으로 통과하지 않게) */
  @Test
  void MCP_라이브러리는_MCP_입구만() {
    noClasses()
        .that()
        .resideOutsideOfPackage("dev.mlaa.agent.mcp..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(MCP_LIBRARY)
        .allowEmptyShould(false)
        .check(CLASSES);
    assertThat(
            CLASSES.stream()
                .filter(k -> k.getPackageName().startsWith("dev.mlaa.agent.mcp"))
                .filter(k ->
                    k.getDirectDependenciesFromSelf().stream()
                        .anyMatch(d ->
                            d.getTargetClass()
                                .getPackageName()
                                .startsWith("io.modelcontextprotocol")))
                .count())
        .isPositive();
  }

  /** 관문 우회 0 — 입구는 도구 구현(읽기 · 쓰기 · 등록표)을 직접 부르지 않고, 도구의 run은 관문만 부른다 */
  @Test
  void 입구는_관문만_거치고_도구_run은_관문만_부른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa.agent.mcp..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "dev.mlaa.agent.context..", "dev.mlaa.agent.write..", "dev.mlaa.agent.registry..")
        .allowEmptyShould(false)
        .check(CLASSES);
    noClasses()
        .that()
        .resideOutsideOfPackages("dev.mlaa.agent.gateway..", "dev.mlaa.agent.registry..")
        .and()
        .haveSimpleNameNotEndingWith("Tests")
        .should()
        .callMethodWhere(
            com.tngtech.archunit.base.DescribedPredicate
                .<com.tngtech.archunit.core.domain.JavaMethodCall>describe(
                    "도구 정의의 run",
                    call ->
                        call.getTarget().getName().equals("run")
                            && call.getTargetOwner()
                                .isAssignableTo("dev.mlaa.agent.gateway.ToolDefinition")))
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** 서버 코드는 모델 호출 클라이언트를 쓰지 않는다 */
  @Test
  void 모델_클라이언트를_쓰지_않는다() {
    noClasses()
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(MODEL_CLIENT)
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** context·proposal·policy는 report(보고 받기)에 기대지 않는다 */
  @Test
  void 보고는_기반_계산과_맥락에_쓰지_않는다() {
    noClasses()
        .that()
        .resideInAnyPackage(
            "dev.mlaa.agent.context..", "dev.mlaa.agent.proposal..", "dev.mlaa.agent.policy..")
        .should()
        .dependOnClassesThat()
        .resideInAPackage("dev.mlaa.agent.report..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** agent는 스케줄러·상태 전이 엔진에 기대지 않는다 */
  @Test
  void 에이전트는_스케줄러와_상태_기계를_쓰지_않는다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa.agent..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(SCHEDULER)
        .orShould()
        .dependOnClassesThat()
        .resideInAnyPackage(STATE_MACHINE)
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  /** 권장 데이터 폴더(resources/agent/[능력]/)마다 workflow.json·evals/가 있다. 데이터가 없으면 통과 */
  @Test
  void 권장_데이터_폴더는_작업_방식과_평가를_갖는다() throws Exception {
    var root = getClass().getClassLoader().getResource("agent/");
    if (root == null) {
      return;
    }
    var required = List.of("workflow.json", "evals/");
    try (var dirs = Files.list(Path.of(root.toURI()))) {
      for (Path d : dirs.filter(Files::isDirectory).toList()) {
        for (String f : required) {
          assertThat(d.resolve(f)).as(d.getFileName() + "/" + f).exists();
        }
      }
    }
  }
}
