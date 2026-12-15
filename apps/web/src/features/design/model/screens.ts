/** 화면 목록 · 화면 상세 설계의 값 — 서버가 준 기록을 화면에 보일 꼴로 */
import type { DrawingModel, ModelArea, ModelItem } from '../drawing/model/drawing';
import { byNo } from '../drawing/model/drawing';

export interface ScreenRow {
  id: string;
  no: string;
  title: string;
  extNo?: string;
  pageKind?: string;
  parent?: string;
  state: string;
  changedAt?: string;
  hasDesign: boolean;
}

/** 화면 목록의 줄 하나 → 화면 줄 */
export function screenRowOf(item: {
  id: string;
  no: string;
  title?: string;
  ext_no?: string;
  page_kind?: string;
  parent: { no: string; title?: string; ext_no?: string } | null;
  state: string;
  changed_at: string;
  design_record_id: string | null;
}): ScreenRow {
  return {
    id: item.id,
    no: item.no,
    title: item.title ?? '',
    extNo: item.ext_no || undefined,
    pageKind: item.page_kind || undefined,
    parent: item.parent
      ? [item.parent.ext_no || item.parent.no, item.parent.title].filter(Boolean).join(' ')
      : undefined,
    state: item.state,
    changedAt: item.changed_at,
    hasDesign: !!item.design_record_id,
  };
}

/** 상태 배지의 색 — 글자와 함께 보인다(색만으로 가르지 않음) */
export function stateTone(state: string): 'success' | 'progress' | 'warning' | 'neutral' {
  return state === '승인'
    ? 'success'
    : state === '승인 뒤 고침'
      ? 'warning'
      : state === '폐기'
        ? 'neutral'
        : 'progress';
}

/** 화면 이름 — 원래 번호와 제목 */
export function screenName(head: { ext_no?: string; no: string; title?: string }): string {
  return [head.ext_no || head.no, head.title].filter(Boolean).join(' ');
}

/** 구성요소 표의 줄 — 영역 줄(묶음 머리) 아래 그 영역의 구성요소, 영역 차례 · 영역 안 차례 */
export type ComponentRow =
  { group: true; area: ModelArea } | { group: false; item: ModelItem; area?: ModelArea };

/** 지금 보는 화면의 구성요소 표 — 영역 순서, 영역 안 순서 */
export function componentRows(model: DrawingModel): ComponentRow[] {
  const me = model.head.screen_record_id;
  const areas = model.areas.filter((a) => a.source_screen_id === me).sort(byNo);
  const items = model.items.filter((i) => i.source_screen_id === me).sort(byNo);
  const rows: ComponentRow[] = [];
  const known = new Set(areas.map((a) => a.no));
  for (const area of areas) {
    rows.push({ group: true, area });
    for (const item of items.filter((i) => i.parent === area.no))
      rows.push({ group: false, item, area });
  }
  for (const item of items.filter((i) => !i.parent || !known.has(i.parent)))
    rows.push({ group: false, item });
  return rows;
}

/** 구성요소의 값 칸 — 예시 · 기본값 · 선택지 가운데 있는 것 */
export function itemValue(item: ModelItem): string {
  const options = (item.options ?? '').split('\n').filter(Boolean);
  return (
    item.example || item.default || (options.length ? options.join(' · ') : item.meaning || '')
  );
}

/** 화면 설계서의 줄 — 기록 읽기가 준 값 묶음의 줄 배열(칸 이름은 종류 정의 그대로) */
type Line = Record<string, unknown>;

function linesOf(record: unknown, name: string): Line[] {
  const values = (record as { field_values?: unknown } | undefined)?.field_values;
  const found = values && typeof values === 'object' ? (values as Line)[name] : undefined;
  return Array.isArray(found) ? (found as Line[]) : [];
}

function text(line: Line, key: string): string {
  const value = line[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** 줄이 가리키는 구성요소 — 번호와, 이 화면의 구성요소 · 영역이면 그 이름 */
export interface ItemRef {
  no: string;
  name: string;
  /** 구성요소 표에 그 번호의 줄이 있는가(있으면 그 줄 · 그림의 번호로 갈 수 있다) */
  known: boolean;
}

function itemRef(no: string, names: ReadonlyMap<string, string>): ItemRef | null {
  if (!no) return null;
  const name = names.get(no);
  return { no, name: name ?? '', known: name !== undefined };
}

/** 지금 보는 화면의 구성요소 · 영역 번호 → 이름 */
export function itemNames(model: DrawingModel): Map<string, string> {
  const me = model.head.screen_record_id;
  const names = new Map<string, string>();
  for (const area of model.areas) if (area.source_screen_id === me) names.set(area.no, area.name);
  for (const item of model.items) if (item.source_screen_id === me) names.set(item.no, item.name);
  return names;
}

function lineKey(line: Line, index: number): string {
  return typeof line.line_id === 'number' ? `l${line.line_id}` : `i${index}`;
}

export interface ActionRow {
  key: string;
  /** 대상 구성요소 — 없으면 화면이 열릴 때의 동작 */
  item: ItemRef | null;
  trigger: string;
  cond: string;
  /** 결과 — 처리와 메시지 */
  process: string;
  message: string;
  onFail: string;
}

/** 동작 표의 줄 — 동작 번호 차례 */
export function actionRows(record: unknown, names: ReadonlyMap<string, string>): ActionRow[] {
  return linesOf(record, 'sca_lines')
    .map((line, index) => ({
      no: text(line, 'sca.no'),
      row: {
        key: lineKey(line, index),
        item: itemRef(text(line, 'sca.item'), names),
        trigger: text(line, 'sca.trigger'),
        cond: text(line, 'sca.cond'),
        process: text(line, 'sca.process'),
        message: text(line, 'sca.message'),
        onFail: text(line, 'sca.on_fail'),
      },
    }))
    .sort(byNo)
    .map((entry) => entry.row);
}

export interface ValidationRow {
  key: string;
  item: ItemRef | null;
  rule: string;
  message: string;
}

/** 검증과 문구 표의 줄 — 검증 번호 차례 */
export function validationRows(
  record: unknown,
  names: ReadonlyMap<string, string>,
): ValidationRow[] {
  return linesOf(record, 'scv_lines')
    .map((line, index) => ({
      no: text(line, 'scv.no'),
      row: {
        key: lineKey(line, index),
        item: itemRef(text(line, 'scv.item'), names),
        rule: text(line, 'scv.rule'),
        message: text(line, 'scv.message'),
      },
    }))
    .sort(byNo)
    .map((entry) => entry.row);
}

/** 화면마다 적는 네 상태 — 이 차례로 보이고, 줄이 없는 상태는 「적지 않음」 줄로 채운다 */
export const SCREEN_STATES = ['빈', '불러오는 중', '오류', '권한 없음'] as const;

export interface StateRow {
  key: string;
  state: string;
  text: string;
  next: string;
  /** 네 상태 가운데 줄이 없어 채운 줄 */
  missing: boolean;
}

/** 상태 표의 줄 — 줄이 하나도 없으면 빈 목록(표가 빈 글을 보인다), 있으면 네 상태 먼저 · 그 밖의 상태는 적힌 차례 */
export function stateRows(record: unknown): StateRow[] {
  const lines = linesOf(record, 'scs_lines');
  if (!lines.length) return [];
  const written = lines.map((line, index) => ({
    key: lineKey(line, index),
    state: text(line, 'scs.state'),
    text: text(line, 'scs.text'),
    next: text(line, 'scs.next'),
    missing: false,
  }));
  const fixed: readonly string[] = SCREEN_STATES;
  const rows: StateRow[] = [];
  for (const state of fixed) {
    const found = written.filter((row) => row.state === state);
    if (found.length) rows.push(...found);
    else rows.push({ key: `m${state}`, state, text: '', next: '', missing: true });
  }
  rows.push(...written.filter((row) => !fixed.includes(row.state)));
  return rows;
}

export interface RoleRow {
  key: string;
  role: string;
  target: string;
  /** 허용 — 정하지 않았으면 null(화면은 「미정」으로 보인다) */
  allowed: boolean | null;
}

/** 권한별 차이 표의 줄 — 적힌 차례 */
export function roleRows(record: unknown): RoleRow[] {
  return linesOf(record, 'scp_lines').map((line, index) => ({
    key: lineKey(line, index),
    role: text(line, 'scp.role'),
    target: text(line, 'scp.target'),
    allowed: typeof line['scp.allowed'] === 'boolean' ? line['scp.allowed'] : null,
  }));
}
