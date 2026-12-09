package dev.mlaa.reporting.docs.service;

import dev.mlaa.reporting.docs.domain.DocumentForm;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * 문서 양식의 등록부 — 서버가 뜰 때 양식 정의 파일을 모두 읽어 검사한다. 겹친 양식 · 겹친 열쇠 · 모르는 줄 공급 · 모르는 셈이면 서버가 뜨지 않는다. 새 양식은
 * 정의 파일 하나로(종류 고유 계산이 있으면 줄 공급 하나를 더해) 시작한다.
 */
@Component
class DocumentForms {

  private final Map<String, DocumentForm> forms = new LinkedHashMap<>();

  DocumentForms(ObjectProvider<FormSource> sources, List<FormRows> suppliers) throws IOException {
    Set<String> rows = new HashSet<>();
    suppliers.forEach(supplier -> rows.add(supplier.name()));
    JsonMapper json = JsonMapper.builder().build();
    List<Resource> files =
        new ArrayList<>(
            Arrays.asList(
                new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:forms/**/*.json")));
    for (FormSource source : sources.orderedStream().toList()) {
      files.addAll(source.files());
    }
    for (Resource file : files) {
      DocumentForm form;
      try (InputStream in = file.getInputStream()) {
        form = json.readValue(in, DocumentForm.class);
      }
      check(form, String.valueOf(file.getFilename()), rows);
      if (forms.put(form.form(), form) != null) {
        throw new IllegalStateException("문서 양식이 겹친다 — " + form.form());
      }
    }
  }

  @Nullable DocumentForm find(String form) {
    return forms.get(form);
  }

  private static void check(DocumentForm form, String file, Set<String> rows) {
    if (form.form() == null
        || form.title() == null
        || form.kind() == null
        || form.columns() == null
        || form.summary() == null) {
      throw new IllegalStateException(file + ": 양식 · 이름 · 종류 · 열 · 셈이 있어야 한다");
    }
    if (!rows.contains(form.rows())) {
      throw new IllegalStateException(file + ": 모르는 줄 공급 — " + form.rows());
    }
    Set<String> keys = new HashSet<>();
    for (DocumentForm.Column column : form.columns()) {
      if (column.key() == null || column.title() == null || !keys.add(column.key())) {
        throw new IllegalStateException(file + ": 열은 겹치지 않는 열쇠와 이름을 갖는다 — " + column.key());
      }
    }
    for (DocumentForm.Count count : form.summary()) {
      String of = count.of();
      boolean known =
          "rows".equals(of)
              || "approved".equals(of)
              || (of != null && of.startsWith("sum:") && keys.contains(of.substring(4)));
      if (count.label() == null || !known) {
        throw new IllegalStateException(file + ": 모르는 셈 — " + of);
      }
    }
    DocumentForm.Body body = form.body();
    if (body != null
        && (body.parts() == null
            || body.parts().isEmpty()
            || body.parts().stream().anyMatch(part -> part.key() == null || part.title() == null)
            || form.group() != null)) {
      throw new IllegalStateException(file + ": 줄마다의 본문은 열쇠와 이름을 가진 토막으로 적고, 묶는 기준과 함께 쓰지 않는다");
    }
    DocumentForm.Group group = form.group();
    if (group != null && (group.field() == null || group.kind() == null)) {
      throw new IllegalStateException(file + ": 묶는 기준은 칸과 묶음 종류를 갖는다");
    }
  }
}
