package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * 기록 종류의 등록부 — 서버가 뜰 때 종류 정의 파일(kinds/…json)을 모두 읽어 검사하고 등록한다.
 *
 * <p>정의가 어긋나면(모르는 형 · 코드 값 없는 코드 칸 · 겹친 종류 · 겹친 키) 서버가 뜨지 않는다. 새 종류는 정의 파일 하나를 더하는 것으로 시작한다.
 */
@Component
public class KindRegistry {

  private static final Set<String> TYPES =
      Set.of("text", "integer", "code", "code-list", "id", "boolean");

  private final Map<String, KindDefinition> kinds = new LinkedHashMap<>();

  KindRegistry() throws IOException {
    JsonMapper json = JsonMapper.builder().build();
    Resource[] files =
        new PathMatchingResourcePatternResolver().getResources("classpath*:kinds/**/*.json");
    for (Resource file : files) {
      KindDefinition definition;
      try (InputStream in = file.getInputStream()) {
        definition = json.readValue(in, KindDefinition.class);
      }
      check(definition, String.valueOf(file.getFilename()));
      if (kinds.put(definition.kind(), definition) != null) {
        throw new IllegalStateException("기록 종류 정의가 겹친다 — " + definition.kind());
      }
    }
  }

  public @Nullable KindDefinition find(String kind) {
    return kinds.get(kind);
  }

  private static void check(KindDefinition definition, String file) {
    if (definition.kind() == null || definition.defVer() == null || definition.fields() == null) {
      throw new IllegalStateException(file + ": 종류 · 정의 버전 · 칸이 있어야 한다");
    }
    checkFields(definition.fields(), file);
    if (definition.lineArrays() != null) {
      for (KindDefinition.LineArray array : definition.lineArrays()) {
        checkFields(array.fields(), file + " · " + array.name());
      }
    }
  }

  private static void checkFields(Iterable<KindDefinition.Field> fields, String where) {
    Set<String> seen = new java.util.HashSet<>();
    for (KindDefinition.Field field : fields) {
      if (!seen.add(field.key())) {
        throw new IllegalStateException(where + ": 칸의 키가 겹친다 — " + field.key());
      }
      if (!TYPES.contains(field.type())) {
        throw new IllegalStateException(where + ": 모르는 형 — " + field.type());
      }
      if (field.type().equals("id") != (field.refKind() != null)
          || field.type().equals("id") != (field.linkKind() != null)) {
        throw new IllegalStateException(where + ": 다른 기록을 가리키는 칸은 가리키는 종류와 링크 종류를 함께 적는다");
      }
      boolean coded = field.type().startsWith("code");
      if (coded && (field.values() == null || field.values().isEmpty())) {
        throw new IllegalStateException(where + ": 코드 칸에 코드 값이 없다 — " + field.key());
      }
    }
  }
}
