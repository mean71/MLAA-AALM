package dev.mlaa.global;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * API 계약 파일(openapi/mlaa.json)의 틀 시험.
 *
 * <p>계약은 설계에서 받은 그대로 싣는다(손으로 고치지 않는다). 화면의 호출 코드는 이 파일에서 만들고, 서버의 연산은 쪽마다 이 파일과 대조한다. 여기서는 파일이 혼자서
 * 온전한지만 본다 — 읽히는지, 연산 ID가 겹치지 않는지, 가리키는 곳이 모두 파일 안에 있는지, 연산마다 권한 행위가 적혀 있는지.
 */
class ApiContractFileTests {

  private static final Set<String> METHODS = Set.of("get", "post", "put", "patch", "delete");

  /** 연산 하나 — 경로 · 메서드 · 내용 */
  private record Operation(String path, String method, JsonNode body) {}

  private static JsonNode contract;
  private static final List<Operation> operations = new ArrayList<>();

  @BeforeAll
  static void read() throws IOException {
    try (InputStream in = ApiContractFileTests.class.getResourceAsStream("/openapi/mlaa.json")) {
      assertThat(in).as("계약 파일").isNotNull();
      contract = JsonMapper.builder().build().readTree(in);
    }
    for (Map.Entry<String, JsonNode> path : contract.path("paths").properties()) {
      for (Map.Entry<String, JsonNode> method : path.getValue().properties()) {
        if (METHODS.contains(method.getKey())) {
          operations.add(new Operation(path.getKey(), method.getKey(), method.getValue()));
        }
      }
    }
  }

  @Test
  void 계약은_OpenAPI_3_1이고_연산이_있다() {
    assertThat(contract.path("openapi").asString()).startsWith("3.1");
    assertThat(operations).hasSizeGreaterThanOrEqualTo(106);
  }

  @Test
  void 경로는_모두_api_v1_아래다() {
    assertThat(operations).allSatisfy(op -> assertThat(op.path()).startsWith("/api/v1/"));
  }

  @Test
  void 연산_ID는_있고_겹치지_않는다() {
    Set<String> seen = new HashSet<>();
    for (Operation op : operations) {
      String id = op.body().path("operationId").asString("");
      assertThat(id).as(op.method() + " " + op.path()).isNotEmpty();
      assertThat(seen.add(id)).as("겹친 연산 ID " + id).isTrue();
    }
  }

  @Test
  void 연산마다_권한_행위가_적혀_있다() {
    assertThat(operations)
        .allSatisfy(op ->
            assertThat(op.body().path("x-mlaa-action").asString(""))
                .as(op.method() + " " + op.path())
                .isNotEmpty());
  }

  @Test
  void 가리키는_곳은_모두_파일_안에_있다() {
    List<String> refs = new ArrayList<>();
    collectRefs(contract, refs);
    assertThat(refs).isNotEmpty();
    for (String ref : refs) {
      assertThat(ref).startsWith("#/");
      JsonNode target = contract;
      for (String part : ref.substring(2).split("/", -1)) {
        target = target.path(part.replace("~1", "/").replace("~0", "~"));
      }
      assertThat(target.isMissingNode()).as("없는 곳을 가리킴 " + ref).isFalse();
    }
  }

  private static void collectRefs(JsonNode node, List<String> refs) {
    if (node.isObject()) {
      for (Map.Entry<String, JsonNode> entry : node.properties()) {
        if (entry.getKey().equals("$ref") && entry.getValue().isString()) {
          refs.add(entry.getValue().asString());
        } else {
          collectRefs(entry.getValue(), refs);
        }
      }
    } else if (node.isArray()) {
      for (JsonNode item : node) {
        collectRefs(item, refs);
      }
    }
  }
}
