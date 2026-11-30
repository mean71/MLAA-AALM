package dev.mlaa.foundation.records.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * 기록 종류 하나의 정의 — 종류마다 다른 값(값 묶음)의 칸과 딸린 줄 배열. 파일(kinds/…json)에서 읽는다.
 *
 * @param kind 기록 종류
 * @param defVer 정의 버전 — 버전을 넣을 때 함께 남긴다
 * @param fields 값 묶음의 칸
 * @param lineArrays 딸린 줄 배열
 */
public record KindDefinition(
    String kind,
    @JsonProperty("def_ver") String defVer,
    List<Field> fields,
    @JsonProperty("line_arrays") @Nullable List<LineArray> lineArrays) {

  /**
   * 칸 하나.
   *
   * @param key 칸의 키(데이터 항목의 키)
   * @param type 형 — text · integer · boolean · code · code-list · id(다른 기록을 가리킴)
   * @param required 꼭 있어야 하는가
   * @param values 코드 값(형이 code · code-list일 때)
   * @param max 글의 최대 길이
   * @param refKind 가리키는 기록의 종류(형이 id일 때 — 같은 프로젝트의 그 종류 기록이어야 한다)
   * @param linkKind 이 칸이 가리켜서 생기는 추적 링크의 종류(형이 id일 때)
   * @param uniqueItems 코드 여럿이 겹치면 안 되는가(형이 code-list일 때)
   */
  public record Field(
      String key,
      String type,
      boolean required,
      @Nullable List<String> values,
      @Nullable Integer max,
      @JsonProperty("ref_kind") @Nullable String refKind,
      @JsonProperty("link_kind") @Nullable String linkKind,
      @JsonProperty("unique_items") @Nullable Boolean uniqueItems) {}

  /**
   * 딸린 줄 배열.
   *
   * @param name 배열 이름
   * @param unique 한 버전 안에서 겹치면 안 되는 칸
   * @param fields 줄의 칸
   */
  public record LineArray(String name, @Nullable List<String> unique, List<Field> fields) {}
}
