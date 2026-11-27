package dev.mlaa.global.config;

import static org.assertj.core.api.Assertions.assertThat;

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
    for (List<UUID> projects : List.of(List.<UUID>of(), List.of(UUID.randomUUID()))) {
      Map<String, Object> params = new HashMap<>();
      params.put("projects", projects);
      params.put("targetKind", "요구");
      params.put("targetId", UUID.randomUUID());
      params.put("limit", 50);
      params.put("offset", 0L);
      String prefix = "dev.mlaa.foundation.audit.mapper.AuditLogMapper.";
      String list = configuration.getMappedStatement(prefix + "list").getBoundSql(params).getSql();
      String count =
          configuration.getMappedStatement(prefix + "count").getBoundSql(params).getSql();
      String condition = list.substring(list.indexOf("WHERE"), list.indexOf("order by a.at"));
      assertThat(count.substring(count.indexOf("WHERE")).strip()).isEqualTo(condition.strip());
      assertThat(list).doesNotContain("in ()");
    }
  }
}
