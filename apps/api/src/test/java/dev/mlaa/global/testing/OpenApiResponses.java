package dev.mlaa.global.testing;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import org.springframework.test.web.servlet.ResultMatcher;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 실제 조회 응답의 칸을 계약과 대조한다. 이름이 정해진 객체는 계약 밖 칸도 거부한다. */
public final class OpenApiResponses {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final JsonNode CONTRACT = contract();

  private OpenApiResponses() {}

  public static ResultMatcher responseSchema(String path) {
    return responseSchema("get", path, 200);
  }

  /** 쓰기 응답도 같은 방식으로 — 연산과 성공 상태를 지정한다 */
  public static ResultMatcher responseSchema(String method, String path, int status) {
    JsonNode schema =
        CONTRACT
            .path("paths")
            .path(path)
            .at("/" + method + "/responses/" + status + "/content/application~1json/schema");
    assertThat(schema.isMissingNode()).as("응답 계약: %s %s", method, path).isFalse();
    return result -> {
      assertThat(result.getResponse().getStatus()).isEqualTo(status);
      check(
          schema,
          JSON.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8)),
          path);
    };
  }

  private static JsonNode contract() {
    try (InputStream stream = OpenApiResponses.class.getResourceAsStream("/openapi/mlaa.json")) {
      if (stream == null) {
        throw new IllegalStateException("API 계약 파일이 없습니다");
      }
      return JSON.readTree(stream);
    } catch (IOException e) {
      throw new IllegalStateException("API 계약을 읽지 못했습니다", e);
    }
  }

  private static void check(JsonNode schema, JsonNode value, String location) {
    assertThat(schema.isMissingNode()).as(location).isFalse();
    if (schema.has("$ref")) {
      check(CONTRACT.at(schema.path("$ref").asString().substring(1)), value, location);
      return;
    }
    for (JsonNode required : schema.path("required")) {
      assertThat(value.has(required.asString()))
          .as("%s.%s 필수", location, required.asString())
          .isTrue();
    }
    if (schema.path("anyOf").isArray()) {
      boolean matches = false;
      for (JsonNode alternative : schema.path("anyOf")) {
        try {
          check(alternative, value, location);
          matches = true;
          break;
        } catch (AssertionError e) {
          // 다음 대안과 대조한다
        }
      }
      assertThat(matches).as("%s: anyOf 중 하나를 만족해야 함", location).isTrue();
    }
    switch (schema.path("type").asString()) {
      case "object" -> {
        assertThat(value.isObject()).as(location).isTrue();
        JsonNode properties = schema.path("properties");
        JsonNode additional = schema.path("additionalProperties");
        for (Map.Entry<String, JsonNode> field : value.properties()) {
          String child = location + "." + field.getKey();
          if (properties.has(field.getKey())) {
            check(properties.path(field.getKey()), field.getValue(), child);
          } else if (additional.isObject()) {
            check(additional, field.getValue(), child);
          } else if (properties.isObject() || (additional.isBoolean() && !additional.asBoolean())) {
            throw new AssertionError(child + ": 계약에 없는 칸");
          }
        }
      }
      case "array" -> {
        assertThat(value.isArray()).as(location).isTrue();
        for (int i = 0; i < value.size(); i++) {
          check(schema.path("items"), value.get(i), location + "[" + i + "]");
        }
      }
      case "string" -> {
        assertThat(value.isString()).as(location).isTrue();
        switch (schema.path("format").asString()) {
          case "uuid" -> UUID.fromString(value.asString());
          case "date-time" -> OffsetDateTime.parse(value.asString());
          default -> {}
        }
      }
      case "integer" -> {
        assertThat(value.isIntegralNumber()).as(location).isTrue();
        if (schema.has("minimum")) {
          assertThat(value.asLong())
              .as(location)
              .isGreaterThanOrEqualTo(schema.path("minimum").asLong());
        }
      }
      case "boolean" -> assertThat(value.isBoolean()).as(location).isTrue();
      case "" -> {} // old · new_value처럼 계약이 값의 형을 제한하지 않은 칸
      default -> throw new AssertionError(location + ": 지원하지 않는 계약 형");
    }
    if (schema.path("enum").isArray()) {
      assertThat(schema.path("enum").valueStream().toList()).as(location).contains(value);
    }
  }
}
