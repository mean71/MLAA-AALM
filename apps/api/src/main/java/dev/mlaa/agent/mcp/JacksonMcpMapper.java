package dev.mlaa.agent.mcp;

import io.modelcontextprotocol.json.McpJsonMapper;
import io.modelcontextprotocol.json.TypeRef;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JavaType;
import tools.jackson.databind.json.JsonMapper;

/** MCP 라이브러리가 쓰는 JSON 읽기 · 쓰기 — 서버가 이미 쓰는 Jackson 3 하나로 채운다(별도 JSON 부품을 더하지 않는다) */
public final class JacksonMcpMapper implements McpJsonMapper {

  private final JsonMapper mapper;

  public JacksonMcpMapper() {
    this.mapper =
        JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
  }

  @Override
  public <T> T readValue(String content, Class<T> type) {
    return mapper.readValue(content, type);
  }

  @Override
  public <T> T readValue(byte[] content, Class<T> type) {
    return mapper.readValue(content, type);
  }

  @Override
  public <T> T readValue(String content, TypeRef<T> type) {
    return mapper.readValue(content, javaType(type));
  }

  @Override
  public <T> T readValue(byte[] content, TypeRef<T> type) {
    return mapper.readValue(content, javaType(type));
  }

  @Override
  public <T> T convertValue(Object value, Class<T> type) {
    return mapper.convertValue(value, type);
  }

  @Override
  public <T> T convertValue(Object value, TypeRef<T> type) {
    return mapper.convertValue(value, javaType(type));
  }

  @Override
  public String writeValueAsString(Object value) {
    return mapper.writeValueAsString(value);
  }

  @Override
  public byte[] writeValueAsBytes(Object value) {
    return mapper.writeValueAsBytes(value);
  }

  /** 검사 예외 없이 글로 쓴다 */
  public String writeValueAsStringUnchecked(Object value) {
    return mapper.writeValueAsString(value);
  }

  private JavaType javaType(TypeRef<?> type) {
    return mapper.constructType(type.getType());
  }
}
