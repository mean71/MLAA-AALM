package dev.mlaa.admin.operator;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethodCall;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import dev.mlaa.admin.operator.service.OperatorBootstrapService;
import dev.mlaa.foundation.account.api.OperatorAccountsApi;
import dev.mlaa.foundation.audit.api.AuditLog;
import dev.mlaa.foundation.group.api.GroupApi;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * 근거 할당 없이 역할을 붙이는 길(가입 · 설치) 가운데 설치 쪽은 설치 서비스 한 곳에서만 부른다 — 운영 조직 만들기 · 운영 조직의 첫 계정들 · 서버 상태 감사 ·
 * 설치 사건도 같다. 다른 곳에서 부르면 실패한다.
 */
class BootstrapCallerRulesTests {

  private static final JavaClasses MAIN =
      new ClassFileImporter()
          .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
          .importPackages("dev.mlaa");

  private static DescribedPredicate<JavaMethodCall> installOnly() {
    Set<String> audit = Set.of("serverAllowed", "installEvent");
    return DescribedPredicate.describe(
        "설치 전용 함수 부르기",
        call -> {
          var target = call.getTarget();
          String owner = target.getOwner().getName();
          return owner.equals(OperatorAccountsApi.class.getName())
              || (owner.equals(GroupApi.class.getName())
                  && target.getName().equals("createOperator"))
              || (owner.equals(AuditLog.class.getName()) && audit.contains(target.getName()));
        });
  }

  @Test
  void 설치_전용_함수는_설치_서비스만_부른다() {
    noClasses()
        .that()
        .doNotHaveFullyQualifiedName(OperatorBootstrapService.class.getName())
        .should()
        .callMethodWhere(installOnly())
        .check(MAIN);
  }
}
