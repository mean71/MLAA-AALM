package dev.mlaa.global.error;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Bean Validation 경로를 JSON 속성명과 0부터 센 배열 위치의 JSON Pointer로 바꾼다. */
final class InputFieldPaths {
  private static final Pattern PART = Pattern.compile("([^ .\\[\\]]+)|\\[(\\d+)\\]");

  private InputFieldPaths() {}

  static String pointer(Class<?> root, String field) {
    StringBuilder path = new StringBuilder();
    Type type = root;
    Matcher parts = PART.matcher(field);
    while (parts.find()) {
      String index = parts.group(2);
      if (index != null) {
        path.append('/').append(index);
        type =
            type instanceof ParameterizedType list
                ? list.getActualTypeArguments()[0]
                : Object.class;
        continue;
      }
      String name = parts.group(1);
      Class<?> owner = type instanceof Class<?> c ? c : Object.class;
      try {
        var property = owner.getDeclaredField(name);
        JsonProperty annotation = property.getAnnotation(JsonProperty.class);
        path.append('/')
            .append(
                escape(
                    annotation == null || annotation.value().isEmpty()
                        ? name
                        : annotation.value()));
        type = property.getGenericType();
      } catch (NoSuchFieldException e) {
        path.append('/').append(escape(name));
        type = Object.class;
      }
    }
    return path.toString();
  }

  private static String escape(String field) {
    return field.replace("~", "~0").replace("/", "~1");
  }
}
