/**
 * 종류 화면 정의 — 기록 종류 하나를 일반 화면 틀(목록 · 옆 패널 · 상세 · 편집 · 줄 표)로 그릴 때 종류마다 다른 것만 적는다.
 * 서버의 종류 정의(칸 키 · 형 · 코드 값)와 같은 칸 키를 쓰고, 화면 쪽에는 사람이 읽는 이름과 빈 값의 뜻만 더한다.
 */

/** 칸의 형 — 서버 종류 정의의 형과 같다 */
export type FieldType = 'text' | 'integer' | 'boolean' | 'code' | 'code-list' | 'id' | 'date';

/** 값 묶음 — 칸 키 → 값(줄 배열이면 줄 목록) */
export type FieldValues = Record<string, unknown>;

/** 줄 하나 — 줄 ID와 줄의 칸 */
export type LineValues = Record<string, unknown> & { line_id?: number };

export interface FieldScreen {
  /** 칸 키(서버 종류 정의의 키) */
  key: string;
  /** 칸 이름(하는 일) */
  label: string;
  type: FieldType;
  /** 코드 값(형이 code · code-list일 때) */
  options?: readonly string[];
  /** 값이 없을 때 보일 글(없으면 「미정」) */
  empty?: string;
  /** 꼭 있어야 하는 칸인가 — 편집에서 비우면 저장하지 않는다 */
  required?: boolean;
  /** 긴 글이면 여러 줄로 편집한다 */
  multiline?: boolean;
  /** 화면 설계 항목 ID(「화면 ID:항목 ID」) */
  designId?: string;
  /** 글의 최대 글자 수(서버 종류 정의의 max와 같게) — 넘으면 저장하지 않고 그 칸에 까닭 */
  max?: number;
  /** 글의 꼴 — 맞지 않으면 저장하지 않고 그 칸에 message */
  pattern?: { regex: string; message: string };
  /** 칸 아래 도움 글(무엇을 적는지) */
  hint?: string;
  /** 편집 패널에 두지 않는 칸(다른 화면이 주인인 값) */
  readOnly?: boolean;
  /** 값을 글로 바꾸는 법(다른 기록을 가리키는 칸의 이름 등) — 없으면 값 그대로 */
  format?: (value: unknown) => string;
}

export interface LineColumnScreen {
  /** 줄의 칸 키 */
  key: string;
  /** 열 이름 */
  label: string;
  /** 열 머리에 올리면 보이는 도움말 */
  help?: string;
  /** 값이 없을 때(없으면 빈칸) */
  empty?: string;
  /** 고정 폭 글자로 보이는가(번호) */
  mono?: boolean;
  /** 값을 글로 바꾸는 법(다른 기록을 가리키는 칸의 이름 등) */
  format?: (value: unknown) => string;
}

export interface LineArrayScreen {
  /** 줄 배열 이름(서버 종류 정의의 배열 이름) */
  name: string;
  /** 줄 배열의 이름 */
  label: string;
  columns: readonly LineColumnScreen[];
  /** 줄이 없을 때 */
  emptyText: string;
  /**
   * 편집에서 이 배열을 「다른 기록 고르기」로 다룬다 — 줄마다 칸 하나(field)가 다른 기록을 가리킬 때.
   * 고를 거리는 편집 패널의 choices[배열 이름]으로 받는다. 없으면 편집 패널은 줄을 그대로 넘긴다
   */
  pick?: {
    field: string;
    /** 하나 이상 골라야 하는 배열 — 「선택」 표시를 두지 않는다 */
    required?: boolean;
    /** 고른 차례에 뜻이 있다(색인의 컬럼 순서) — 고른 것마다 몇째인지 보인다 */
    ordered?: boolean;
    /** 화면 설계 항목 ID */
    designId?: string;
  };
}

export interface KindScreen {
  /** 기록 종류(서버 종류 정의의 이름) */
  kind: string;
  /** 종류를 부르는 말(「요구」) */
  noun: string;
  /** 칸 */
  fields: readonly FieldScreen[];
  /** 옆 패널(엿보기)에 보일 칸의 키 */
  peekFields: readonly string[];
  /** 상세 「내용」에 보일 칸의 키(설명은 「@description」) */
  detailFields: readonly string[];
  /** 상세 설명 줄의 화면 설계 항목 ID */
  descriptionDesignId?: string;
  /** 딸린 줄 배열 */
  lineArrays: readonly LineArrayScreen[];
  /** 옆 패널의 줄 표 — 배열과 열(처음 몇 줄만) */
  peekLines?: { array: string; columns: readonly LineColumnScreen[]; label: string };
}

/** 그 칸의 화면 정의 */
export function fieldOf(screen: KindScreen, key: string): FieldScreen | undefined {
  return screen.fields.find((field) => field.key === key);
}

/** 칸 값을 사람이 읽는 글로 — 여럿은 가운뎃점으로, 참 · 거짓은 예 · 아니오, 없으면 정의의 빈 값 글 */
export function fieldText(field: FieldScreen, value: unknown): string {
  if (value === undefined || value === null || value === '') return field.empty ?? '미정';
  if (field.format) return field.format(value);
  if (Array.isArray(value)) return value.length ? value.join(' · ') : (field.empty ?? '미정');
  if (typeof value === 'boolean') return value ? '예' : '아니오';
  return String(value);
}

/** 줄 칸 값을 글로 — 여럿은 가운뎃점으로 */
export function lineText(column: LineColumnScreen, value: unknown): string {
  if (column.format && value !== undefined && value !== null && value !== '')
    return column.format(value);
  if (Array.isArray(value)) return value.length ? value.join(' · ') : (column.empty ?? '');
  if (value === undefined || value === null || value === '') return column.empty ?? '';
  return String(value);
}

/** 서버가 준 값 묶음 — 객체가 아니면 빈 묶음 */
export function valuesOf(record: object | undefined): FieldValues {
  const values = (record as { field_values?: unknown } | undefined)?.field_values;
  return typeof values === 'object' && values !== null ? (values as FieldValues) : {};
}

/** 그 배열의 줄 */
export function linesOf(values: FieldValues, array: string): LineValues[] {
  const lines = values[array];
  return Array.isArray(lines) ? (lines as LineValues[]) : [];
}

/** 줄의 열쇠 — 줄 ID(없으면 차례) */
export function lineKey(line: LineValues, index: number): string {
  return line.line_id !== undefined ? String(line.line_id) : 'n' + index;
}
