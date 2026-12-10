/** 화면 · 화면 설계서 쓰기의 순수 계산 — 고르는 값 · 검사 · 줄 더하기 · 고치기 · 빼기(서버를 부르지 않는다) */
import { linesOf, type FieldValues, type LineValues } from '../../foundation/records';

/** 화면 종류 — 화면 설계에서 쓰는 값 */
export const PAGE_KINDS = [
  '틀',
  '목록',
  '상세',
  '탭',
  '현황',
  '양식',
  '대화 상자',
  '옆 패널',
  '그림',
  '문서',
  '상태',
  '정적',
] as const;

export interface UiType {
  name: string;
  /** 누르는 것 */
  press?: boolean;
  /** 값을 받는 것 */
  receive?: boolean;
  /** 열 이름을 적는 것 */
  columns?: boolean;
  /** 선택지를 적는 것 */
  options?: boolean;
}

/** UI 유형 — 고르는 목록(목록에 없는 이름도 적을 수 있다) */
export const UI_TYPES: readonly UiType[] = [
  { name: '화면 제목' },
  { name: '표시 값' },
  { name: '상태 배지' },
  { name: '버튼', press: true },
  { name: '링크', press: true },
  { name: '입력 필드', receive: true },
  { name: '여러 줄 입력', receive: true },
  { name: '날짜 선택', receive: true },
  { name: '드롭다운', receive: true, options: true },
  { name: '체크박스', receive: true },
  { name: '라디오 버튼', receive: true, options: true },
  { name: '스위치', receive: true },
  { name: '입력 양식', receive: true },
  { name: '탭', receive: true, options: true },
  { name: '검색 조건', receive: true },
  { name: '표(그리드)', columns: true },
  { name: '트리' },
  { name: '행렬', columns: true },
  { name: '다이어그램' },
  { name: '화면 그림' },
  { name: '대화 상자(모달)' },
  { name: '알림 메시지(토스트)' },
  { name: '파일 첨부', receive: true },
  { name: '빈 화면 안내' },
  { name: '오류 안내' },
  { name: '프로필 이미지' },
  { name: '비교 보기' },
];

export function uiTypeOf(name: string): UiType | undefined {
  return UI_TYPES.find((type) => type.name === name);
}

/** 구성요소의 값 갈래(서버 종류 정의의 코드) — UI 유형에서 정해진다 */
export function itemKindOf(uiType: string): '입력' | '표시' | '버튼' | '링크' | '표' {
  const type = uiTypeOf(uiType);
  if (type?.press) return uiType === '링크' ? '링크' : '버튼';
  if (type?.columns) return '표';
  return type?.receive ? '입력' : '표시';
}

export const TRIGGERS = ['누름', '입력', '고름', '화면 열림'] as const;

const PICKED = ['드롭다운', '체크박스', '라디오 버튼', '스위치', '탭'];

/** 그 구성요소가 받을 수 있는 계기 — 첫 값이 미리 고른 값. 구성요소가 없으면 화면이 열릴 때 */
export function triggersFor(item: LineValues | undefined): readonly string[] {
  if (!item) return ['화면 열림'];
  const name = String(item['sci.ui_type'] ?? '');
  const type = uiTypeOf(name);
  if (type?.press) return ['누름'];
  if (PICKED.includes(name)) return ['고름', '누름'];
  if (type?.receive) return ['입력', '고름'];
  if (type?.columns) return ['누름', '고름'];
  return TRIGGERS.filter((trigger) => trigger !== '화면 열림');
}

/** 값을 받는 구성요소인가 — 검증은 이것에만 건다 */
export function receives(item: LineValues): boolean {
  return item['sci.kind'] === '입력' || !!uiTypeOf(String(item['sci.ui_type'] ?? ''))?.receive;
}

const NUMBER = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+(?:-[TD]\d+)*$/;

/** 화면 번호의 꼴 — 맞으면 null */
export function numberProblem(no: string, pageKind: string): string | null {
  const ok =
    NUMBER.test(no) &&
    (pageKind !== '탭' || /-T\d+$/.test(no)) &&
    (pageKind !== '대화 상자' || /-D\d+$/.test(no));
  return ok ? null : '번호가 규칙에 맞지 않습니다 — 예: PG-DSN-12, 탭은 -T1, 대화 상자는 -D1';
}

/** 번호를 지을 때 찾을 머리글 — 탭 · 대화 상자는 부모 번호, 그 밖은 부모와 같은 묶음 */
export function numberStem(pageKind: string, parentNo: string): string {
  if (!parentNo) return '';
  if (pageKind === '탭') return `${parentNo}-T`;
  if (pageKind === '대화 상자') return `${parentNo}-D`;
  const match = /^(.*-)\d+(?:-[TD]\d+)*$/.exec(parentNo);
  return match ? match[1]! : '';
}

/** 다음 번호 — 같은 머리글로 쓴 가장 큰 번호의 다음. 지을 수 없으면 빈 글 */
export function suggestNumber(pageKind: string, parentNo: string, used: readonly string[]): string {
  const stem = numberStem(pageKind, parentNo);
  if (!stem) return '';
  let max = 0;
  let width = stem.endsWith('-T') || stem.endsWith('-D') ? 1 : 2;
  for (const no of used) {
    if (!no.startsWith(stem)) continue;
    const rest = no.slice(stem.length);
    if (!/^\d+$/.test(rest)) continue;
    max = Math.max(max, Number(rest));
    width = Math.max(width, rest.length);
  }
  return stem + String(max + 1).padStart(width, '0');
}

export type Errors = Record<string, string>;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const lineCount = (value: unknown) =>
  text(value)
    .split('\n')
    .filter((line) => line.trim()).length;

/** 빈 칸을 뺀 줄 — 빈 글 · 없음은 보내지 않는다 */
export function compact(line: LineValues): LineValues {
  const next: LineValues = {};
  for (const [key, value] of Object.entries(line)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && !value.trim()) continue;
    next[key] = typeof value === 'string' ? value.trim() : value;
  }
  return next;
}

/** 같은 줄인가 — 줄 ID */
const sameLine = (a: LineValues, b: LineValues) =>
  a.line_id !== undefined && a.line_id === b.line_id;

/** 줄 하나를 더하거나(줄 ID 없음) 바꾼 값 묶음 */
export function putLine(
  values: FieldValues,
  array: string,
  line: LineValues,
  clientKey: string,
): FieldValues {
  const lines = linesOf(values, array);
  const clean = compact(line);
  const next =
    clean.line_id === undefined
      ? [...lines, { ...clean, client_line_key: clientKey }]
      : lines.map((old) => (sameLine(old, clean) ? clean : old));
  return { ...values, [array]: next };
}

/** 줄 하나를 뺀 값 묶음 */
export function dropLine(values: FieldValues, array: string, lineId: number): FieldValues {
  return {
    ...values,
    [array]: linesOf(values, array).filter((line) => line.line_id !== lineId),
  };
}

/** 구성요소(영역)를 지울 때 함께 사라지는 것 */
export function itemDependents(values: FieldValues, no: string) {
  return {
    actions: linesOf(values, 'sca_lines').filter((line) => line['sca.item'] === no),
    validations: linesOf(values, 'scv_lines').filter((line) => line['scv.item'] === no),
    children: linesOf(values, 'sci_lines').filter((line) => line['sci.parent'] === no),
  };
}

/** 구성요소 하나를 지운 값 묶음 — 그 동작 · 검증 · 영역 배치도 함께 */
export function dropItem(values: FieldValues, no: string): FieldValues {
  return {
    ...values,
    sci_lines: linesOf(values, 'sci_lines').filter((line) => line['sci.no'] !== no),
    scl_lines: linesOf(values, 'scl_lines').filter((line) => line['scl.area'] !== no),
    sca_lines: linesOf(values, 'sca_lines').filter((line) => line['sca.item'] !== no),
    scv_lines: linesOf(values, 'scv_lines').filter((line) => line['scv.item'] !== no),
  };
}

export interface LineChange {
  path: { array: string; line_id?: number; client_line_key?: string };
  new_value: unknown;
}

const ARRAYS = ['sci_lines', 'scl_lines', 'sca_lines', 'scv_lines', 'scp_lines', 'scs_lines'];

/** 승인된 설계서를 고칠 때 — 바뀐 줄만 변경 요청의 칸 경로로(바꾼 줄은 통째로, 뺀 줄은 빈 값) */
export function lineChanges(before: FieldValues, after: FieldValues): LineChange[] {
  const changes: LineChange[] = [];
  for (const array of ARRAYS) {
    const old = linesOf(before, array);
    const now = linesOf(after, array);
    for (const line of old) {
      if (line.line_id === undefined) continue;
      const next = now.find((candidate) => sameLine(candidate, line));
      if (!next) changes.push({ path: { array, line_id: line.line_id }, new_value: null });
      else if (JSON.stringify(next) !== JSON.stringify(line)) {
        const { line_id: lineId, ...rest } = next;
        changes.push({ path: { array, line_id: lineId }, new_value: rest });
      }
    }
    for (const line of now) {
      if (line.line_id !== undefined) continue;
      const { client_line_key: key, ...rest } = line;
      changes.push({ path: { array, client_line_key: String(key) }, new_value: rest });
    }
  }
  return changes;
}

export function checkScreen(values: FieldValues, checkNumber: boolean): Errors {
  const errors: Errors = {};
  const kind = text(values['scr.page_kind']);
  const no = text(values['scr.ext_no']);
  if (!kind) errors['scr.page_kind'] = '화면 종류를 골라 주세요';
  if ((kind === '탭' || kind === '대화 상자') && !text(values['scr.parent']))
    errors['scr.parent'] = '탭과 대화 상자는 부모 화면을 골라 주세요';
  if (!no) errors['scr.ext_no'] = '화면 번호를 적어 주세요';
  else if (checkNumber) {
    const problem = numberProblem(no, kind);
    if (problem) errors['scr.ext_no'] = problem;
  }
  if (!text(values['@title'])) errors['@title'] = '화면 이름을 적어 주세요';
  if (!lineCount(values['scr.persona']))
    errors['scr.persona'] = '이 화면에 오는 사람을 적어 주세요';
  if (!lineCount(values['scr.purpose']))
    errors['scr.purpose'] = '하러 오는 일을 한 줄 이상 적어 주세요';
  if (!text(values['scr.done'])) errors['scr.done'] = '일을 끝낸 뒤의 상태를 적어 주세요';
  return errors;
}

/** 새 영역을 만들며 놓는 구성요소의 영역 칸 값 — 「+이름」 */
export const NEW_AREA = '+';
export const NEW_AREA_NAMED = '+*';

export const AREA_PLACES = ['위', '본문', '옆', '아래'] as const;

export function checkItem(values: FieldValues, record: FieldValues, lineId?: number): Errors {
  const errors: Errors = {};
  const name = text(values['sci.name']);
  const type = text(values['sci.ui_type']);
  const area = text(values['sci.parent']);
  if (!name) errors['sci.name'] = '이름을 적어 주세요';
  else if (
    linesOf(record, 'sci_lines').some(
      (line) =>
        line.line_id !== lineId &&
        text(line['sci.name']) === name &&
        text(line['sci.parent']) === area,
    )
  )
    errors['sci.name'] = '이 영역에 같은 이름의 구성요소가 있습니다';
  if (!type) errors['sci.ui_type'] = 'UI 유형을 골라 주세요';
  if (!area) errors['sci.parent'] = '영역을 골라 주세요';
  if (area === NEW_AREA_NAMED && !text(values['area.name']))
    errors['area.name'] = '새 영역의 이름을 적어 주세요';
  if (uiTypeOf(type)?.columns && !lineCount(values['sci.columns']))
    errors['sci.columns'] = '표에는 열이 하나 이상 있어야 합니다';
  if (uiTypeOf(type)?.options && lineCount(values['sci.options']) < 2)
    errors['sci.options'] = '선택지를 둘 이상 적어 주세요';
  return errors;
}

export function checkArea(values: FieldValues, record: FieldValues, lineId?: number): Errors {
  const errors: Errors = {};
  const name = text(values['sci.name']);
  if (!name) errors['sci.name'] = '이름을 적어 주세요';
  else if (
    linesOf(record, 'sci_lines').some(
      (line) =>
        line.line_id !== lineId && line['sci.kind'] === '영역' && text(line['sci.name']) === name,
    )
  )
    errors['sci.name'] = '같은 이름의 영역이 있습니다';
  return errors;
}

export function checkAction(values: FieldValues, record: FieldValues, lineId?: number): Errors {
  const errors: Errors = {};
  if (!text(values['sca.trigger'])) errors['sca.trigger'] = '계기를 골라 주세요';
  if (!text(values['sca.process'])) errors['sca.process'] = '처리를 적어 주세요';
  else if (!text(values['sca.on_fail']))
    errors['sca.on_fail'] = '처리가 되지 않았을 때 사용자가 무엇을 보는지 적어 주세요';
  const twin = linesOf(record, 'sca_lines').some(
    (line) =>
      line.line_id !== lineId &&
      text(line['sca.item']) === text(values['sca.item']) &&
      text(line['sca.trigger']) === text(values['sca.trigger']) &&
      text(line['sca.cond']) === text(values['sca.cond']),
  );
  if (twin) errors['sca.item'] = '같은 계기와 조건의 동작이 이미 있습니다';
  return errors;
}

export function checkValidation(values: FieldValues, record: FieldValues, lineId?: number): Errors {
  const errors: Errors = {};
  if (!text(values['scv.item'])) errors['scv.item'] = '값을 받는 구성요소를 골라 주세요';
  if (!text(values['scv.rule'])) errors['scv.rule'] = '규칙을 적어 주세요';
  else if (
    linesOf(record, 'scv_lines').some(
      (line) =>
        line.line_id !== lineId &&
        text(line['scv.item']) === text(values['scv.item']) &&
        text(line['scv.rule']) === text(values['scv.rule']),
    )
  )
    errors['scv.rule'] = '같은 규칙이 이미 있습니다';
  if (!text(values['scv.message'])) errors['scv.message'] = '걸렸을 때 보일 문구를 적어 주세요';
  return errors;
}
