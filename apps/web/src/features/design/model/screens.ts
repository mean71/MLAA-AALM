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
