package dev.mlaa.global;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static org.assertj.core.api.Assertions.assertThat;

import architecture.fixture.seed.SeedCall;
import architecture.fixture.seed.SeedReference;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaCodeUnitAccess;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import dev.mlaa.alm.planning.api.Assignments;
import dev.mlaa.alm.planning.api.DecisionReads;
import dev.mlaa.alm.planning.api.RequirementReads;
import dev.mlaa.alm.planning.api.WorkDependencies;
import dev.mlaa.alm.planning.api.WorkItemReads;
import dev.mlaa.foundation.changerequest.api.ChangeRequests;
import dev.mlaa.foundation.changerequest.api.TraceLinks;
import dev.mlaa.foundation.project.api.ProjectMembers;
import dev.mlaa.foundation.records.api.RecordAccess;
import dev.mlaa.foundation.records.api.RecordBatchWrites;
import dev.mlaa.foundation.records.api.RecordReads;
import dev.mlaa.foundation.records.api.RecordWrites;
import dev.mlaa.reporting.docs.api.DocumentViews;
import java.lang.reflect.GenericArrayType;
import java.lang.reflect.Method;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.lang.reflect.WildcardType;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * 공개 면 — 다른 모듈(에이전트)이 부를 서비스 메서드가 이름 인터페이스 api에서 모두 닿는다. 메서드의 인자 · 결과 형식과 그 안의 값 형식까지 같은 이름 인터페이스에
 * 든다(모듈 안쪽 형식이 새지 않는다).
 */
class PublicFaceTests {

  /** 모듈 → 그 모듈의 공개 면 인터페이스 */
  private static final List<Face> FACES =
      List.of(
          new Face("records", RecordReads.class),
          new Face("records", RecordWrites.class),
          new Face("records", RecordBatchWrites.class),
          new Face("changerequest", ChangeRequests.class),
          new Face("changerequest", TraceLinks.class),
          new Face("planning", RequirementReads.class),
          new Face("planning", DecisionReads.class),
          new Face("planning", WorkItemReads.class),
          new Face("planning", WorkDependencies.class),
          new Face("planning", Assignments.class),
          new Face("project", ProjectMembers.class),
          new Face("docs", DocumentViews.class));

  /**
   * 에이전트 도구가 부를 서비스 메서드 수 — 기록 읽기 4 · 요구 읽기 2 · 쓰기 5 · 일괄 1 · 변경 요청 3 · 추적 4 · 결정 1 · 작업 3 · 의존 4 ·
   * 담당 2 · 구성원 1 · 문서 1 = 31(추적에 끊기 · 출발 기록 찾기 — 결정 167 ③)
   */
  private static final int METHODS = 31;

  record Face(String module, Class<?> type) {}

  /**
   * 엔진의 모듈 사이 면(RecordAccess) — 상속한 메서드까지 이름 · 인자 형식 · 반환형 전체로 고정한다(오버로드 · 상위 인터페이스로 늘어도 잡힘). 늘면
   * 리뷰를 거쳐 이 목록을 고친다. 쓰기는 씨앗(prepareProject) · 잠금 · 승인 표시 · 변경 요청 반영뿐이고, 프로젝트 씨앗은 프로젝트 모듈만 만든다
   */
  private static final List<String> RECORD_ACCESS =
      List.of(
          "approved(java.util.UUID, java.util.UUID, int) : void",
          "find(java.util.UUID, java.lang.Integer) : dev.mlaa.foundation.records.api.RecordAccess$Snapshot",
          "headTable(java.lang.String) : dev.mlaa.foundation.records.api.RecordAccess$HeadTable",
          "kindTraits(java.lang.String) : dev.mlaa.foundation.records.api.RecordAccess$KindTraits",
          "lastChanges(java.util.UUID, java.lang.String, java.time.OffsetDateTime, int) : java.util.List<dev.mlaa.foundation.records.api.RecordAccess$LastChange>",
          "lock(java.util.UUID) : void",
          "prepareProject(dev.mlaa.global.common.CurrentAccount, java.util.UUID) : java.util.Map<java.lang.String, java.util.UUID>",
          "referrerCount(java.util.UUID, java.util.UUID, java.lang.String) : int",
          "requireProjectVisible(dev.mlaa.global.common.CurrentAccount, java.util.UUID) : void",
          "seedLinks() : java.util.Set<java.lang.String>",
          "validate(java.util.UUID, java.lang.String, java.lang.String, java.util.Map<java.lang.String, java.lang.Object>) : void",
          "views(java.util.UUID, java.util.List<dev.mlaa.foundation.records.api.RecordHead>, boolean) : java.util.List<dev.mlaa.foundation.records.dto.RecordDtos$RecordView>",
          "writeFromChangeRequest(dev.mlaa.global.common.CurrentAccount, java.util.UUID, int, java.lang.String, java.util.Map<java.lang.String, java.lang.Object>, java.util.UUID) : int");

  /** 메서드 전체 시그니처 — 이름(인자 형식) : 반환형, 형식은 제네릭까지 */
  static String signature(Method m) {
    StringBuilder out = new StringBuilder(m.getName()).append('(');
    Type[] params = m.getGenericParameterTypes();
    for (int i = 0; i < params.length; i++) {
      out.append(i == 0 ? "" : ", ").append(params[i].getTypeName());
    }
    return out.append(") : ").append(m.getGenericReturnType().getTypeName()).toString();
  }

  static List<String> signatures(Class<?> type) {
    return java.util.Arrays.stream(type.getMethods())
        .filter(m -> !m.isSynthetic())
        .map(PublicFaceTests::signature)
        .sorted()
        .toList();
  }

  @Test
  void 엔진의_모듈_사이_면이_정한_메서드만_가진다() {
    assertThat(signatures(RecordAccess.class)).isEqualTo(RECORD_ACCESS);
  }

  /** 씨앗(RecordAccess.prepareProject)을 부르거나 메서드 참조로 넘기는 곳 — 프로젝트 모듈(과 엔진 자신) 밖이면 위반 */
  static ArchRule seedRule() {
    return classes()
        .that()
        .resideOutsideOfPackages("dev.mlaa.foundation.project..", "dev.mlaa.foundation.records..")
        .should(
            new ArchCondition<JavaClass>("RecordAccess.prepareProject를 부르거나 참조하지 않는다") {
              @Override
              public void check(JavaClass item, ConditionEvents events) {
                Stream.<JavaCodeUnitAccess<?>>concat(
                        item.getMethodCallsFromSelf().stream(),
                        item.getMethodReferencesFromSelf().stream())
                    .filter(access ->
                        access.getTarget().getName().equals("prepareProject")
                            && access.getTarget().getOwner().isAssignableTo(RecordAccess.class))
                    .forEach(access ->
                        events.add(SimpleConditionEvent.violated(access, access.getDescription())));
              }
            })
        .allowEmptyShould(true);
  }

  @Test
  void 프로젝트_씨앗은_프로젝트_모듈만_만든다() {
    seedRule().check(LayerRulesTests.CLASSES);
  }

  @Test
  void 씨앗_경계_시험이_호출과_메서드_참조를_둘_다_거부한다() {
    for (Class<?> sample : List.of(SeedCall.class, SeedReference.class)) {
      assertThat(seedRule().evaluate(new ClassFileImporter().importClasses(sample)).hasViolation())
          .as(sample.getSimpleName())
          .isTrue();
    }
  }

  @Test
  void 도구가_부를_메서드가_모두_공개_면에_있다() {
    long count =
        FACES.stream()
            .flatMap(f -> java.util.Arrays.stream(f.type().getMethods()))
            .filter(m -> !m.isSynthetic())
            .count();
    assertThat(count).isEqualTo(METHODS);
  }

  @Test
  void 공개_면의_인터페이스와_형식이_모두_이름_인터페이스_api에_든다() {
    for (Face face : FACES) {
      var module = ModularityTests.MODULES.getModuleByName(face.module()).orElseThrow();
      var api = module.getNamedInterfaces().getByName("api").orElseThrow();
      Set<Class<?>> seen = new LinkedHashSet<>();
      collect(face.type(), seen);
      for (Class<?> type : seen) {
        assertThat(api.contains(type)).as("%s의 api에 %s", face.module(), type.getName()).isTrue();
      }
    }
  }

  private static void collect(Class<?> type, Set<Class<?>> seen) {
    if (!type.getName().startsWith("dev.mlaa.") || !seen.add(type)) {
      return;
    }
    if (type.getName().startsWith("dev.mlaa.global.")) {
      seen.remove(type); // 전역은 다른 모듈의 이름 인터페이스(common · port)
      return;
    }
    for (Method m : type.getDeclaredMethods()) {
      collect(m.getGenericReturnType(), seen);
      for (Type p : m.getGenericParameterTypes()) {
        collect(p, seen);
      }
    }
    for (var c :
        type.getRecordComponents() == null
            ? new java.lang.reflect.RecordComponent[0]
            : type.getRecordComponents()) {
      collect(c.getGenericType(), seen);
    }
    for (Class<?> nested : type.getDeclaredClasses()) {
      collect(nested, seen);
    }
  }

  private static void collect(Type type, Set<Class<?>> seen) {
    if (type instanceof Class<?> c) {
      collect(c, seen);
    } else if (type instanceof ParameterizedType p) {
      collect(p.getRawType(), seen);
      for (Type a : p.getActualTypeArguments()) {
        collect(a, seen);
      }
    } else if (type instanceof GenericArrayType g) {
      collect(g.getGenericComponentType(), seen);
    } else if (type instanceof WildcardType w) {
      for (Type b : w.getUpperBounds()) {
        collect(b, seen);
      }
    }
  }
}
