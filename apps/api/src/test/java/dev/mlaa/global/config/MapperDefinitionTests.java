package dev.mlaa.global.config;

import static org.assertj.core.api.Assertions.assertThat;

import dev.mlaa.alm.planning.requirement.domain.RequirementQuery;
import dev.mlaa.global.common.ListConditions;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.session.Configuration;
import org.junit.jupiter.api.Test;

/** DB를 열기 전에 매퍼 정의와 감사 목록·건수의 공통 조건을 확인한다. */
class MapperDefinitionTests {
  private static Configuration configuration() {
    Configuration configuration = new Configuration();
    configuration.getTypeHandlerRegistry().register(UUID.class, new UuidTypeHandler());
    return configuration;
  }

  @Test
  void 문서와_감사와_버전_매퍼가_읽힌다() throws Exception {
    Configuration configuration = configuration();
    for (String resource :
        List.of(
            // 문서 매퍼가 작업 매퍼의 계층 번호 토막을 가져다 쓰므로 먼저 읽는다
            "mapper/planning/work/WorkMapper.xml",
            // 문서 매퍼와 요구 매퍼가 요구의 빈칸 조각을, 요구 매퍼가 기록 머리 줄 조각을 가져다 쓴다
            "mapper/planning/requirement/RequirementGaps.xml",
            "mapper/planning/requirement/RequirementMapper.xml",
            "mapper/docs/DocumentMapper.xml",
            "mapper/audit/AuditLogMapper.xml",
            "mapper/records/RecordMapper.xml")) {
      try (InputStream input = getClass().getClassLoader().getResourceAsStream(resource)) {
        assertThat(input).isNotNull();
        new XMLMapperBuilder(input, configuration, resource, configuration.getSqlFragments())
            .parse();
      }
    }
    assertThat(
            configuration.hasStatement("dev.mlaa.foundation.records.mapper.RecordMapper.versions"))
        .isTrue();
  }

  @Test
  void 감사_목록과_수의_조건은_프로젝트가_없어도_같다() throws Exception {
    Configuration configuration = configuration();
    String resource = "mapper/audit/AuditLogMapper.xml";
    try (InputStream input = getClass().getClassLoader().getResourceAsStream(resource)) {
      new XMLMapperBuilder(input, configuration, resource, configuration.getSqlFragments()).parse();
    }
    for (List<UUID> projects : List.of(List.<UUID>of(), List.of(UUID.randomUUID())))
      for (ListConditions conditions :
          List.of(
              new ListConditions(null, List.of(), 1, 50),
              new ListConditions(
                  "허용", List.of(new ListConditions.Order("decision", true)), 1, 50))) {
        Map<String, Object> params = new HashMap<>();
        params.put("projects", projects);
        params.put("targetKind", "요구");
        params.put("targetId", UUID.randomUUID());
        params.put("conditions", conditions);
        String prefix = "dev.mlaa.foundation.audit.mapper.AuditLogMapper.";
        String list =
            configuration.getMappedStatement(prefix + "list").getBoundSql(params).getSql();
        String count =
            configuration.getMappedStatement(prefix + "count").getBoundSql(params).getSql();
        String condition = list.substring(list.indexOf("WHERE"), list.indexOf("order by"));
        assertThat(count.substring(count.indexOf("WHERE")).strip()).isEqualTo(condition.strip());
        assertThat(list).doesNotContain("in ()");
      }
  }

  @Test
  void 요구_목록의_모든_정렬과_조건은_드라이버가_파싱하고_매개변수를_보존한다() throws Exception {
    Configuration configuration = configuration();
    for (String resource :
        List.of(
            "mapper/records/RecordMapper.xml",
            "mapper/planning/requirement/RequirementGaps.xml",
            "mapper/planning/requirement/RequirementMapper.xml")) {
      try (InputStream input = getClass().getClassLoader().getResourceAsStream(resource)) {
        new XMLMapperBuilder(input, configuration, resource, configuration.getSqlFragments())
            .parse();
      }
    }
    // 드라이버는 실행 시 의존성이므로 반사로 부른다. DB 연결 없이 실제 드라이버의 문자열 검사를 거친다.
    var parser =
        Class.forName("org.postgresql.core.Parser")
            .getMethod(
                "parseJdbcSql",
                String.class,
                boolean.class,
                boolean.class,
                boolean.class,
                boolean.class,
                boolean.class,
                String[].class);
    for (String field :
        List.of(
            "no",
            "title",
            "version",
            "state",
            "req.class",
            "req.status",
            "req.order",
            "record_version_at")) {
      for (boolean descending : List.of(false, true)) {
        var orders = List.of(new RequirementQuery.Order(field, descending));
        for (RequirementQuery query :
            List.of(
                new RequirementQuery(null, null, null, null, false, null, null, orders),
                new RequirementQuery("비기능", "2", "필수", "초안", false, "검증 방법 없음", "분석", orders),
                new RequirementQuery(null, null, null, null, true, "시험 케이스 없음", "%", orders),
                new RequirementQuery("미정", "미정", null, null, false, null, null, orders),
                new RequirementQuery(null, null, null, "폐기", true, "받은 설계 없음", null, orders))) {
          var params =
              Map.of("projectId", UUID.randomUUID(), "query", query, "limit", 25, "offset", 0L);
          for (String statement : List.of("requirements", "countRequirements")) {
            var bound =
                configuration
                    .getMappedStatement(
                        "dev.mlaa.alm.planning.requirement.mapper.RequirementMapper." + statement)
                    .getBoundSql(params);
            List<?> parsed =
                (List<?>)
                    parser.invoke(
                        null, bound.getSql(), true, true, false, false, false, new String[0]);
            assertThat(parsed).hasSize(1);
            int[] positions =
                (int[])
                    parsed.getFirst().getClass().getField("bindPositions").get(parsed.getFirst());
            assertThat(positions).hasSize(bound.getParameterMappings().size());
          }
        }
      }
    }
  }
}
