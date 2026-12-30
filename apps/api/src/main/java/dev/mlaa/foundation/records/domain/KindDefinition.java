package dev.mlaa.foundation.records.domain;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * 기록 종류 하나의 정의 — 종류마다 다른 값(값 묶음)의 칸과 딸린 줄 배열, 프로젝트에 넣는 규칙. 파일(kinds/…json)에서 읽는다.
 *
 * @param kind 기록 종류
 * @param defVer 정의 버전 — 버전을 넣을 때 함께 남긴다
 * @param fields 값 묶음의 칸
 * @param lineArrays 딸린 줄 배열
 * @param rule 프로젝트에 넣는 종류 규칙(없으면 프로젝트에 넣지 않는다 — 쓰지 못하는 종류)
 * @param assignable 담당을 둘 수 있는 종류인가
 * @param approvalRequest 결재를 요청할 수 있는 종류인가
 * @param store 머리 표 저장(없으면 값 묶음에만)
 * @param projectSeed 프로젝트를 만들 때 함께 만드는 기록(없으면 null)
 */
public record KindDefinition(
    String kind,
    @JsonProperty("def_ver") String defVer,
    List<Field> fields,
    @JsonProperty("line_arrays") @Nullable List<LineArray> lineArrays,
    @Nullable Rule rule,
    @Nullable Boolean assignable,
    @JsonProperty("approval_request") @Nullable Boolean approvalRequest,
    @Nullable HeadStore store,
    @JsonProperty("project_seed") @Nullable ProjectSeed projectSeed) {

  /** 정본 — 종류 정의 파일은 이 생성자로 읽는다 */
  @JsonCreator
  public KindDefinition {}

  /** 옛 꼴(씨앗 없음) — 코드로 정의를 만드는 곳(시험)이 쓴다 */
  public KindDefinition(
      String kind,
      String defVer,
      List<Field> fields,
      @Nullable List<LineArray> lineArrays,
      @Nullable Rule rule,
      @Nullable Boolean assignable,
      @Nullable Boolean approvalRequest,
      @Nullable HeadStore store) {
    this(kind, defVer, fields, lineArrays, rule, assignable, approvalRequest, store, null);
  }

  /**
   * 프로젝트를 만들 때 함께 만드는 기록.
   *
   * @param link 프로젝트가 이 기록을 고정할 때 쓰는 연결 이름(프로젝트 모듈이 안다)
   * @param title 첫 버전의 제목
   * @param values 첫 버전의 값 묶음 — 만들기와 같은 입력 준비(기본값 · 처음 값 · 서버가 채우는 칸)를 지난다
   */
  public record ProjectSeed(String link, String title, Map<String, Object> values) {}

  /** 담당을 둘 수 있는가 */
  public boolean canAssign() {
    return Boolean.TRUE.equals(assignable);
  }

  /** 결재를 요청할 수 있는가 */
  public boolean canRequestApproval() {
    return Boolean.TRUE.equals(approvalRequest);
  }

  /** 줄 배열 목록(없으면 빈 목록) */
  public List<LineArray> arrays() {
    return lineArrays == null ? List.of() : lineArrays;
  }

  /**
   * 칸 하나.
   *
   * @param key 칸의 키(데이터 항목의 키)
   * @param type 형 — text · integer · boolean · code · code-list · date(날짜 — 연-월-일) · id(다른 기록을 가리킴)
   *     · member(이 조직의 구성원 하나를 가리킴)
   * @param required 꼭 있어야 하는가
   * @param values 코드 값(형이 code · code-list일 때)
   * @param max 글의 최대 길이
   * @param min 수의 가장 작은 값(형이 integer일 때, 없으면 가리지 않는다)
   * @param refKind 가리키는 기록의 종류(형이 id일 때 — 같은 프로젝트의 그 종류 기록이어야 한다)
   * @param linkKind 이 칸이 가리켜서 생기는 추적 링크의 종류(형이 id일 때)
   * @param uniqueItems 코드 여럿이 겹치면 안 되는가(형이 code-list일 때)
   * @param initial 새 기록의 처음 값 — 만들 때 서버가 넣고, 다른 값을 실어 보내면 받지 않는다(형이 code일 때, 없으면 보낸 값 그대로)
   * @param fill 서버가 채우는 칸 — 지금은 "record_no"(기록 번호) 하나. 값 묶음에 열쇠가 있으면 받지 않는다(없으면 보낸 값 그대로)
   * @param approvalOnly 사람 승인으로만 갖는 값 — 이 값을 실어 보내면 받지 않는다(형이 code일 때, 없으면 가리지 않는다)
   * @param defaultValue 만들 때 생략하거나 null이면 넣는 값(없으면 생략 그대로)
   * @param onUpdateOmit 값 묶음으로 고칠 때 생략하면 — "default"(기본값) · "keep"(앞 판 값). 없으면 생략 그대로
   */
  public record Field(
      String key,
      String type,
      boolean required,
      @Nullable List<String> values,
      @Nullable Integer max,
      @Nullable Integer min,
      @JsonProperty("ref_kind") @Nullable String refKind,
      @JsonProperty("link_kind") @Nullable String linkKind,
      @JsonProperty("unique_items") @Nullable Boolean uniqueItems,
      @Nullable String initial,
      @Nullable String fill,
      @JsonProperty("approval_only") @Nullable String approvalOnly,
      @JsonProperty("default") @Nullable Object defaultValue,
      @JsonProperty("on_update_omit") @Nullable String onUpdateOmit) {

    /** 정본 — 종류 정의 파일은 이 생성자로 읽는다 */
    @JsonCreator
    public Field {}

    /** 칸 속성 없는 꼴 — 칸 속성 넷은 null */
    public Field(
        String key,
        String type,
        boolean required,
        @Nullable List<String> values,
        @Nullable Integer max,
        @Nullable Integer min,
        @Nullable String refKind,
        @Nullable String linkKind,
        @Nullable Boolean uniqueItems,
        @Nullable String initial) {
      this(
          key,
          type,
          required,
          values,
          max,
          min,
          refKind,
          linkKind,
          uniqueItems,
          initial,
          null,
          null,
          null,
          null);
    }
  }

  /**
   * 딸린 줄 배열.
   *
   * @param name 배열 이름
   * @param unique 한 버전 안에서 겹치면 안 되는 칸
   * @param fields 줄의 칸
   * @param store 줄을 두는 표
   * @param number 서버가 매기는 줄 번호(없으면 번호를 매기지 않는 줄 배열)
   * @param refs 같은 버전 안의 다른 줄을 가리키는 칸(없으면 가리키지 않음)
   */
  public record LineArray(
      String name,
      @Nullable List<String> unique,
      List<Field> fields,
      @Nullable LineStore store,
      @Nullable LineNumber number,
      @Nullable List<LineRef> refs) {

    /** 줄 가리킴 목록(없으면 빈 목록) */
    public List<LineRef> lineRefs() {
      return refs == null ? List.of() : refs;
    }
  }

  /**
   * 같은 버전 안의 다른 줄을 가리키는 줄 칸 — 이 줄의 칸 값이 대상 배열의 어느 줄의 열쇠 칸 값과 같아야 한다(화면 항목의 부모 영역처럼). 같은 요청에 실린 줄만
   * 본다 — 번호가 아직 없는 새 줄(서버가 매길 줄)은 가리킬 수 없다.
   *
   * @param field 가리키는 이 줄의 칸(글 칸)
   * @param array 가리키는 대상 줄 배열
   * @param key 대상 줄의 열쇠 칸
   * @param where 대상 줄이 가져야 하는 칸 값(없으면 아무 줄)
   * @param acyclic 같은 배열을 따라가 제자리로 돌아오면 안 되는가
   */
  public record LineRef(
      String field,
      String array,
      String key,
      @Nullable Map<String, String> where,
      @Nullable Boolean acyclic) {}

  /**
   * 서버가 매기는 줄 번호 — 번호 없이 온 새 줄에 그 기록의 모든 버전에서 쓴 가장 큰 숫자 번호의 다음부터 보낸 차례로 매긴다. 걷어낸 줄의 번호는 새 줄에 다시 쓰지
   * 않는다(번호를 실어 보낸 새 줄이 그 기록에서 이미 쓴 번호를 쓰면 거부한다). 이미 있는 줄의 번호는 보낸 그대로다.
   *
   * @param field 번호를 두는 줄의 칸(글 칸)
   */
  public record LineNumber(String field) {}

  /**
   * 딸린 줄을 두는 표 — 종류마다 따로 둔 줄 표. 표는 기록 · 버전 · 줄 ID · 조직 칸(rec_id · ver · no · org_id)을 갖고, 줄의 칸은 칸
   * 대응대로 그 표의 칸에 놓인다.
   *
   * @param table 표 이름(mlaa 스키마)
   * @param columns 줄의 칸 키 → 표의 칸 이름
   * @param order 읽을 때 줄의 차례(줄의 칸 키 — 그 뒤는 줄 ID 순)
   * @param position 줄의 차례(0부터)를 담는 칸 이름 — 적으면 그 표에는 줄 ID 칸(no)이 없고 보낸 차례가 곧 줄 ID다
   */
  public record LineStore(
      String table,
      Map<String, String> columns,
      @Nullable List<String> order,
      @Nullable String position) {

    /** 줄 ID를 담는 칸 — 차례가 곧 줄 ID인 표면 그 차례 칸, 아니면 no */
    public String idColumn() {
      return position == null ? "no" : position;
    }
  }

  /**
   * 값 묶음의 칸을 두는 머리 표 — 종류마다 따로 둔, 버전마다 한 줄인 표. 표는 기록 · 버전 · 조직 칸(rec_id · ver · org_id)을 갖고, 칸 대응에
   * 적은 칸은 그 표의 칸에만 놓인다(값 묶음에는 두지 않는다). 대응에 없는 칸은 값 묶음에 남는다.
   *
   * @param table 표 이름(mlaa 스키마)
   * @param columns 칸 키 → 표의 칸 이름
   */
  public record HeadStore(String table, Map<String, String> columns) {}

  /**
   * 프로젝트에 넣는 종류 규칙의 처음 값.
   *
   * @param prefix 번호 접두
   * @param digits 번호 자릿수
   * @param action 쓰기 행위
   * @param approvable 승인 대상인가
   */
  public record Rule(String prefix, int digits, String action, boolean approvable) {}
}
