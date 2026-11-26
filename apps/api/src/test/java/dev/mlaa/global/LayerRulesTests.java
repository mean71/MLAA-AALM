package dev.mlaa.global;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import org.junit.jupiter.api.Test;

/** 모듈 안 계층 규칙 — controller → service → domain, service → mapper → domain. 공개 면(api)은 안쪽 계층을 모른다. */
class LayerRulesTests {

  static final JavaClasses CLASSES = new ClassFileImporter().importPackages("dev.mlaa");

  @Test
  void 도메인은_다른_계층을_모른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa..domain..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "dev.mlaa..controller..",
            "dev.mlaa..service..",
            "dev.mlaa..mapper..",
            "dev.mlaa..dto..",
            "dev.mlaa..api..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  @Test
  void 입구는_매퍼를_모른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa..controller..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage("dev.mlaa..mapper..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  @Test
  void 업무_흐름은_입구를_모른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa..service..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage("dev.mlaa..controller..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  @Test
  void 매퍼는_입구와_업무_흐름을_모른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa..mapper..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage("dev.mlaa..controller..", "dev.mlaa..service..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }

  @Test
  void 공개_면은_안쪽_계층을_모른다() {
    noClasses()
        .that()
        .resideInAPackage("dev.mlaa..api..")
        .should()
        .dependOnClassesThat()
        .resideInAnyPackage(
            "dev.mlaa..controller..",
            "dev.mlaa..service..",
            "dev.mlaa..domain..",
            "dev.mlaa..mapper..")
        .allowEmptyShould(true)
        .check(CLASSES);
  }
}
