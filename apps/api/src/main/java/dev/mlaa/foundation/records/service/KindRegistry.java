package dev.mlaa.foundation.records.service;

import dev.mlaa.foundation.records.domain.KindDefinition;
import dev.mlaa.foundation.records.spi.KindSource;
import dev.mlaa.global.common.MlaaException;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * 기록 종류의 등록부 — 서버가 뜰 때 종류 정의 파일을 모두 읽어 검사하고 등록한다.
 *
 * <p>정의가 어긋나면(모르는 형 · 코드 값 없는 코드 칸 · 겹친 종류 · 겹친 키 · 줄 표 대응이 칸과 다름 · 머리 표 대응이 없는 칸을 가리킴 · 이름 꼴이 틀린 표
 * · 칸) 서버가 뜨지 않는다. 새 종류는 정의 파일 하나를 더하는 것으로 시작한다.
 */
@Component
public class KindRegistry {

  /** 제품의 종류 정의 자리 */
  static final String PRODUCT_KINDS = "classpath*:kinds/**/*.json";

  private static final Set<String> TYPES =
      Set.of("text", "integer", "code", "code-list", "id", "boolean", "date", "member");

  /** 줄 표 · 머리 표와 그 칸의 이름 — 정의 파일에서만 오지만 SQL에 이름으로 들어가므로 꼴을 좁힌다 */
  private static final Pattern NAME = Pattern.compile("[a-z_][a-z0-9_]{0,62}");

  /** 줄 표가 늘 갖는 칸 — 칸 대응에 쓰지 못한다 */
  private static final Set<String> KEY_COLUMNS = Set.of("rec_id", "ver", "no", "org_id");

  /** 머리 표가 늘 갖는 칸 — 칸 대응에 쓰지 못한다 */
  private static final Set<String> HEAD_KEY_COLUMNS = Set.of("rec_id", "ver", "org_id");

  /** 머리 표의 칸에 놓을 수 있는 형 */
  private static final Set<String> HEAD_TYPES = Set.of("text", "integer", "boolean", "code", "id");

  private static final Pattern ACTION = Pattern.compile("P-[A-Z0-9-]+");

  private final Map<String, KindDefinition> kinds = new LinkedHashMap<>();

  @Autowired
  KindRegistry(ObjectProvider<KindSource> sources) throws IOException {
    this(sources.orderedStream().toList());
  }

  KindRegistry(List<KindSource> sources) throws IOException {
    JsonMapper json = JsonMapper.builder().build();
    List<Resource> files =
        new ArrayList<>(
            Arrays.asList(new PathMatchingResourcePatternResolver().getResources(PRODUCT_KINDS)));
    for (KindSource source : sources) {
      files.addAll(source.files());
    }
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
    checkSeedLinks(kinds.values());
  }

  public @Nullable KindDefinition find(String kind) {
    return kinds.get(kind);
  }

  /** 프로젝트 씨앗이 있는 종류 — 연결 이름 차례(자원을 읽은 차례와 상관없이 만드는 차례가 정해진다) */
  public List<KindDefinition> seeded() {
    return kinds.values().stream()
        .filter(definition -> definition.projectSeed() != null)
        .sorted(Comparator.comparing(definition -> definition.projectSeed().link()))
        .toList();
  }

  /** 등록된 종류 전부(읽은 차례) */
  public Collection<KindDefinition> all() {
    return Collections.unmodifiableCollection(kinds.values());
  }

  /** 프로젝트 씨앗의 연결 이름은 종류 사이에서 겹치지 않는다 */
  static void checkSeedLinks(Collection<KindDefinition> definitions) {
    Set<String> links = new HashSet<>();
    for (KindDefinition definition : definitions) {
      KindDefinition.ProjectSeed seed = definition.projectSeed();
      if (seed != null && !links.add(seed.link())) {
        throw new IllegalStateException("프로젝트 씨앗의 연결 이름이 겹친다 — " + seed.link());
      }
    }
  }

  static void check(KindDefinition definition, String file) {
    if (definition.kind() == null || definition.defVer() == null || definition.fields() == null) {
      throw new IllegalStateException(file + ": 종류 · 정의 버전 · 칸이 있어야 한다");
    }
    checkFields(definition.fields(), file);
    checkSeed(definition, file);
    checkHead(definition, file);
    Set<String> arrayNames = new HashSet<>();
    for (KindDefinition.LineArray array : definition.arrays()) {
      String where = file + " · " + array.name();
      if (!arrayNames.add(array.name())) {
        throw new IllegalStateException(file + ": 줄 배열 이름이 겹친다 — " + array.name());
      }
      checkFields(array.fields(), where);
      for (KindDefinition.Field field : array.fields()) {
        if (field.initial() != null || Set.of("date", "member").contains(field.type())) {
          throw new IllegalStateException(
              where + ": 줄의 칸에는 처음 값 · 날짜 · 구성원 형을 쓰지 않는다 — " + field.key());
        }
        // 새 줄은 처음 값을 미리 넣지 않는다 — 칸 속성은 값 묶음의 칸에만
        if (field.fill() != null
            || field.approvalOnly() != null
            || field.defaultValue() != null
            || field.onUpdateOmit() != null) {
          throw new IllegalStateException(
              where + ": 줄의 칸에는 칸 속성(채움 · 승인 전용 · 기본값 · 고칠 때 생략)을 쓰지 않는다 — " + field.key());
        }
      }
      checkStore(array, where);
    }
    checkLineRefs(definition, file);
    KindDefinition.Rule rule = definition.rule();
    if (rule != null
        && (rule.prefix() == null
            || rule.prefix().length() > 500
            || rule.digits() < 0
            || rule.action() == null
            || !ACTION.matcher(rule.action()).matches())) {
      throw new IllegalStateException(file + ": 종류 규칙은 번호 접두 · 자릿수(0 이상) · 쓰기 행위(P-…)를 갖는다");
    }
  }

  /** 줄 가리킴 — 이 배열의 글 칸이 있는 배열의 칸을 가리키고, 조건 칸도 그 배열에 있어야 한다 */
  private static void checkLineRefs(KindDefinition definition, String file) {
    Map<String, KindDefinition.LineArray> arrays = new LinkedHashMap<>();
    definition.arrays().forEach(array -> arrays.put(array.name(), array));
    for (KindDefinition.LineArray array : definition.arrays()) {
      for (KindDefinition.LineRef ref : array.lineRefs()) {
        String where = file + " · " + array.name() + " · 줄 가리킴 " + ref.field();
        KindDefinition.LineArray target = ref.array() == null ? null : arrays.get(ref.array());
        boolean fieldOk =
            array.fields().stream()
                .anyMatch(f -> f.key().equals(ref.field()) && f.type().equals("text"));
        if (!fieldOk || target == null || !hasField(target, ref.key())) {
          throw new IllegalStateException(where + ": 가리키는 칸은 이 줄의 글 칸, 대상은 있는 줄 배열의 칸이어야 한다");
        }
        if (ref.where() != null
            && !ref.where().keySet().stream().allMatch(k -> hasField(target, k))) {
          throw new IllegalStateException(where + ": 대상 조건의 칸이 대상 줄 배열에 없다");
        }
        if (Boolean.TRUE.equals(ref.acyclic()) && !target.name().equals(array.name())) {
          throw new IllegalStateException(where + ": 순환 검사는 같은 줄 배열을 가리킬 때만 쓴다");
        }
      }
    }
  }

  private static boolean hasField(KindDefinition.LineArray array, @Nullable String key) {
    return key != null && array.fields().stream().anyMatch(f -> f.key().equals(key));
  }

  /** 머리 표 — 표 · 칸 이름의 꼴이 맞고, 대응은 이 종류의 칸만 가리키며, 표의 칸에 놓을 수 있는 형이어야 한다 */
  private static void checkHead(KindDefinition definition, String file) {
    KindDefinition.HeadStore store = definition.store();
    if (store == null) {
      return;
    }
    if (store.table() == null || store.columns() == null || store.columns().isEmpty()) {
      throw new IllegalStateException(file + ": 머리 표는 표 이름과 칸 대응을 적는다");
    }
    if (!NAME.matcher(store.table()).matches()) {
      throw new IllegalStateException(file + ": 머리 표 이름의 꼴이 틀렸다 — " + store.table());
    }
    Map<String, KindDefinition.Field> fields = new LinkedHashMap<>();
    definition.fields().forEach(field -> fields.put(field.key(), field));
    Set<String> columns = new HashSet<>();
    for (Map.Entry<String, String> entry : store.columns().entrySet()) {
      KindDefinition.Field field = fields.get(entry.getKey());
      if (field == null || !HEAD_TYPES.contains(field.type())) {
        throw new IllegalStateException(
            file + ": 머리 표 칸 대응은 이 종류의 글 · 수 · 참거짓 · 코드 · 기록 칸만 가리킨다 — " + entry.getKey());
      }
      String column = entry.getValue();
      if (column == null || !NAME.matcher(column).matches() || HEAD_KEY_COLUMNS.contains(column)) {
        throw new IllegalStateException(file + ": 머리 표 칸 이름의 꼴이 틀렸다 — " + column);
      }
      if (!columns.add(column)) {
        throw new IllegalStateException(file + ": 머리 표 칸이 겹친다 — " + column);
      }
    }
  }

  private static void checkStore(KindDefinition.LineArray array, String where) {
    KindDefinition.LineStore store = array.store();
    if (store == null || store.table() == null || store.columns() == null) {
      throw new IllegalStateException(where + ": 줄 배열은 줄을 두는 표와 칸 대응을 적는다");
    }
    if (!NAME.matcher(store.table()).matches()) {
      throw new IllegalStateException(where + ": 줄 표 이름의 꼴이 틀렸다 — " + store.table());
    }
    Set<String> keys = new HashSet<>();
    array.fields().forEach(field -> keys.add(field.key()));
    if (!keys.equals(store.columns().keySet())) {
      throw new IllegalStateException(where + ": 줄 표 칸 대응은 줄의 칸 전부와 같아야 한다");
    }
    Set<String> columns = new HashSet<>();
    for (String column : store.columns().values()) {
      if (column == null || !NAME.matcher(column).matches() || KEY_COLUMNS.contains(column)) {
        throw new IllegalStateException(where + ": 줄 표 칸 이름의 꼴이 틀렸다 — " + column);
      }
      if (!columns.add(column)) {
        throw new IllegalStateException(where + ": 줄 표 칸이 겹친다 — " + column);
      }
    }
    String position = store.position();
    if (position != null
        && (!NAME.matcher(position).matches()
            || KEY_COLUMNS.contains(position)
            || columns.contains(position)
            || array.number() != null)) {
      throw new IllegalStateException(where + ": 줄 차례 칸의 이름이 틀렸다 — " + position);
    }
    if (store.order() != null && !keys.containsAll(store.order())) {
      throw new IllegalStateException(where + ": 줄 차례는 줄의 칸으로 적는다");
    }
    KindDefinition.LineNumber number = array.number();
    if (number != null
        && array.fields().stream()
            .noneMatch(
                field -> field.key().equals(number.field()) && field.type().equals("text"))) {
      throw new IllegalStateException(where + ": 서버가 매기는 줄 번호는 줄의 글 칸으로 적는다");
    }
  }

  private static void checkFields(Iterable<KindDefinition.Field> fields, String where) {
    Set<String> seen = new HashSet<>();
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
      if (field.min() != null && !field.type().equals("integer")) {
        throw new IllegalStateException(where + ": 가장 작은 값은 수 칸에만 적는다 — " + field.key());
      }
      List<String> values = field.values();
      boolean coded = field.type().startsWith("code");
      if (coded && (values == null || values.isEmpty())) {
        throw new IllegalStateException(where + ": 코드 칸에 코드 값이 없다 — " + field.key());
      }
      String initial = field.initial();
      if (initial != null
          && (!field.type().equals("code") || values == null || !values.contains(initial))) {
        throw new IllegalStateException(where + ": 처음 값은 코드 칸의 코드 값 가운데 하나로 적는다 — " + field.key());
      }
      if (field.type().equals("code-list")
          && values != null
          && values.stream().anyMatch(value -> value.contains(","))) {
        throw new IllegalStateException(where + ": 코드 여럿 칸의 값에는 쉼표를 쓰지 않는다 — " + field.key());
      }
      checkAttributes(field, where);
    }
  }

  /**
   * 프로젝트 씨앗 — 연결 이름 · 제목이 있고, 번호 규칙이 있는 종류이며(없으면 프로젝트 만들기마다 실패), 값은 만들기와 같은 입력 준비(기본값 → 처음 값 → 서버가
   * 채우는 칸의 자리 값)를 지나 정의 검증을 통과한다(기동 때 한 번 — 실제 번호는 만들 때 매긴다)
   */
  private static void checkSeed(KindDefinition definition, String file) {
    KindDefinition.ProjectSeed seed = definition.projectSeed();
    if (seed == null) {
      return;
    }
    String at = file + " · 프로젝트 씨앗";
    if (seed.link() == null
        || seed.link().isBlank()
        || seed.title() == null
        || seed.title().isBlank()
        || seed.values() == null) {
      throw new IllegalStateException(at + ": 연결 이름 · 제목 · 값 묶음이 있어야 한다");
    }
    if (definition.rule() == null) {
      throw new IllegalStateException(at + ": 씨앗이 있는 종류는 번호 규칙이 있어야 한다");
    }
    try {
      KindValidator.validate(definition, new KindInput().forCreate(definition, seed.values()));
    } catch (MlaaException e) {
      throw new IllegalStateException(at + ": 값이 정의 검증에 걸린다 — " + e.getMessage(), e);
    }
  }

  /** 칸 속성 — 서버가 채우는 칸 · 승인 전용 값 · 기본값 · 고칠 때 생략의 뜻 */
  private static void checkAttributes(KindDefinition.Field field, String where) {
    String at = where + " · " + field.key();
    List<String> values = field.values();
    String fill = field.fill();
    if (fill != null
        && (!fill.equals(KindInput.RECORD_NO)
            || !field.type().equals("text")
            || field.initial() != null
            || field.defaultValue() != null)) {
      throw new IllegalStateException(at + ": 서버가 채우는 칸은 record_no 하나, 글 칸이고 처음 값 · 기본값과 함께 못 쓴다");
    }
    String approvalOnly = field.approvalOnly();
    if (approvalOnly != null
        && (!field.type().equals("code") || values == null || !values.contains(approvalOnly))) {
      throw new IllegalStateException(at + ": 승인 전용 값은 코드 칸의 코드 값 가운데 하나로 적는다");
    }
    Object fallback = field.defaultValue();
    // 승인 전용 값을 서버가 넣으면 쓰기 권한만으로 승인 값이 저장된다
    if (approvalOnly != null
        && (approvalOnly.equals(fallback) || approvalOnly.equals(field.initial()))) {
      throw new IllegalStateException(at + ": 승인 전용 값은 기본값 · 처음 값으로 쓰지 못한다");
    }
    if (fallback != null && (field.initial() != null || !fits(field, fallback))) {
      throw new IllegalStateException(at + ": 기본값은 칸 형에 맞게 적고 처음 값과 함께 못 쓴다");
    }
    if (fallback != null) {
      // 저장할 때와 같은 값 하나 검사(없는 날짜 · 최솟값 · 길이 · 겹침 · 빈 글)
      try {
        KindValidator.checkValue(field, fallback);
      } catch (MlaaException e) {
        throw new IllegalStateException(
            at + ": 기본값이 칸 검사에 걸린다 — " + e.errors().getFirst().message(), e);
      }
    }
    String omit = field.onUpdateOmit();
    if (omit != null
        && !(omit.equals(KindInput.OMIT_KEEP)
            || (omit.equals(KindInput.OMIT_DEFAULT) && fallback != null))) {
      throw new IllegalStateException(at + ": 고칠 때 생략은 keep이거나, 기본값이 있을 때 default로 적는다");
    }
  }

  /** 기본값이 칸 형에 맞는가 — 코드는 코드 값 가운데, 코드 여럿은 코드 값의 글 목록 */
  private static boolean fits(KindDefinition.Field field, Object value) {
    List<String> values = field.values();
    return switch (field.type()) {
      case "text", "date" -> value instanceof String;
      case "integer" -> value instanceof Integer;
      case "boolean" -> value instanceof Boolean;
      case "code" -> value instanceof String code && values != null && values.contains(code);
      case "code-list" ->
          value instanceof List<?> list
              && values != null
              && list.stream()
                  .allMatch(item -> item instanceof String code && values.contains(code));
      default -> false;
    };
  }
}
