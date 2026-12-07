package dev.mlaa.reporting.docs.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * 문서 양식 하나의 정의 — 어느 종류의 기록을 어떤 열로, 무엇으로 묶어 그리는가. 파일(forms/…json)에서 읽는다.
 *
 * @param form 양식(경로의 값)
 * @param title 양식 이름
 * @param kind 줄이 되는 기록 종류
 * @param rows 줄 공급 — 종류 고유 계산이 있는 양식이면 그 공급의 이름, 없으면 「기록」(종류의 칸만으로 그린다)
 * @param group 묶는 기준(없으면 절 하나)
 * @param columns 표의 열
 * @param summary 머리의 셈
 * @param body 줄마다의 본문(없으면 표만) — 표 뒤에 줄(기록)마다 글 절 하나
 * @param pageSize 한 번에 싣는 줄 수(묶는 기준이 없는 양식만 — 없으면 전부 싣는다). 나머지는 절의 다음 쪽으로 이어 읽는다
 */
public record DocumentForm(
    String form,
    String title,
    String kind,
    String rows,
    @Nullable Group group,
    List<Column> columns,
    List<Count> summary,
    @Nullable Body body,
    @JsonProperty("page_size") @Nullable Integer pageSize) {

  /**
   * 묶는 기준 — 줄의 칸 하나가 가리키는 기록마다 절 하나.
   *
   * @param field 줄에서 묶음을 가리키는 칸
   * @param kind 묶음 기록의 종류
   * @param statusField 묶음 기록의 저장 상태 칸(보이는 상태 = 보류 · 폐기는 그대로, 지금 판이 승인본이면 승인, 그 밖은 후보)
   * @param shown 싣는 묶음의 보이는 상태(없으면 전부)
   * @param mark 절 머리에 표지를 붙이는 보이는 상태 — 그 묶음이 실리면 검토본
   */
  public record Group(
      String field,
      String kind,
      @JsonProperty("status_field") @Nullable String statusField,
      @Nullable List<String> shown,
      @Nullable String mark) {}

  /**
   * 표의 열.
   *
   * @param key 열쇠(줄 공급이 내는 칸 이름 — 「기록」 공급이면 no · title · version · state · updated_at 또는 칸 키)
   * @param title 열 이름
   * @param field 값이 온 칸(원천 표시 — 없으면 null)
   * @param array 값이 온 줄 배열 전체(원천 표시 — 없으면 null)
   * @param empty 값이 없을 때의 이유(없으면 「미정」)
   */
  public record Column(
      String key,
      String title,
      @Nullable String field,
      @Nullable String array,
      @Nullable String empty) {}

  /**
   * 줄마다의 본문 — 기록 하나를 글 절 하나로(제목 = 번호와 제목), 토막을 적힌 차례대로 싣는다.
   *
   * @param parts 본문의 토막
   */
  public record Body(List<Part> parts) {}

  /**
   * 본문의 토막 하나.
   *
   * @param key 열쇠(줄 공급이 내는 칸 이름)
   * @param title 토막 이름
   * @param empty 값이 없을 때 보일 글(없으면 「미정」)
   */
  public record Part(String key, String title, @Nullable String empty) {}

  /**
   * 머리의 셈 하나.
   *
   * @param label 이름
   * @param of rows(줄 수) · approved(승인된 줄 수) · sum:열쇠(그 열의 수 합)
   */
  public record Count(String label, String of) {}
}
