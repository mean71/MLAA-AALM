package dev.mlaa.agent.registry;

import java.util.List;
import java.util.Map;

/**
 * 도구 등록표의 한 줄.
 *
 * @param name 도구 이름
 * @param mode 읽기 · 쓰기
 * @param optional 밀리면 빼는 선택 도구인가
 * @param heavy 무거운 요청으로 따로 세는가
 * @param actions 판정 행위들 — {@code @kinds}는 종류 정의의 쓰기 행위 전부
 * @param operation 사람 길의 같은 연산 ID(계약)
 * @param service 부르는 공개 면 메서드
 * @param description 도구 목록의 설명
 * @param input 입력 모양(JSON Schema) — 종류 정의에서 채우는 자리는 표지로 둔다
 */
public record ToolSpec(
    String name,
    String mode,
    boolean optional,
    boolean heavy,
    List<String> actions,
    String operation,
    String service,
    String description,
    Map<String, Object> input) {

  /** 종류 정의의 쓰기 행위 전부를 뜻하는 표지 */
  public static final String KIND_ACTIONS = "@kinds";

  public boolean writes() {
    return mode.equals("write");
  }
}
