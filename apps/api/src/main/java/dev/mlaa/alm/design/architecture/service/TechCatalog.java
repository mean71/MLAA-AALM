package dev.mlaa.alm.design.architecture.service;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** 기술 스택 표준 항목표 — 서비스에 딸린 고정 표(프로젝트 자료가 아니다). 항목 번호는 기술 선택 기록이 가리키므로 지우지 않는다. */
@Component
public class TechCatalog {

  /** 묶음 · 항목 · 따라오는 필수 규칙 */
  public record Table(String version, List<Group> groups, List<Rule> rules) {}

  /**
   * 묶음.
   *
   * @param scope 「프로젝트」이거나 앱 종류 — 앱 종류인 묶음은 그 종류의 컨테이너가 있을 때 나온다
   */
  public record Group(String id, String name, String scope, List<Item> items) {}

  /**
   * 항목.
   *
   * @param level 필수 · 권장 · 선택
   * @param versionRequired 값이 있으면 버전도 적는 항목인가
   * @param values 제품 이름을 고르는 값 목록(없으면 자유 입력)
   * @param onlyWhenFollowed 규칙이 걸리거나 값이 있을 때만 나오는 항목인가
   */
  public record Item(
      String id,
      String name,
      String level,
      @JsonProperty("version_required") boolean versionRequired,
      String why,
      @Nullable List<String> values,
      @JsonProperty("only_when_followed") boolean onlyWhenFollowed) {}

  /**
   * 따라오는 필수 — {@code items} 가운데 하나에 값이 있으면({@code values}가 있으면 그 값일 때) {@code then}이 꼭 적는 항목이 되고
   * {@code shows}가 보인다.
   */
  public record Rule(
      String id,
      String name,
      List<String> items,
      List<String> values,
      List<String> then,
      List<String> shows,
      @JsonProperty("version_required") boolean versionRequired) {}

  private final Table table;
  private final Map<String, Item> items = new LinkedHashMap<>();

  public TechCatalog() {
    try (InputStream in = new ClassPathResource("tech/catalog.json").getInputStream()) {
      table = JsonMapper.builder().build().readValue(in, Table.class);
    } catch (IOException e) {
      throw new UncheckedIOException("기술 스택 표준 항목표를 읽지 못했다", e);
    }
    table
        .groups()
        .forEach(group ->
            group
                .items()
                .forEach(item -> {
                  if (items.put(item.id(), item) != null) {
                    throw new IllegalStateException("표준 항목 번호가 겹친다 — " + item.id());
                  }
                }));
  }

  public Table table() {
    return table;
  }

  public @Nullable Item item(String id) {
    return items.get(id);
  }
}
