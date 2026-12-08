import { describe, expect, it } from 'vitest';

import {
  PC_WIDTH,
  UI_MAP,
  altText,
  computeDrawing,
  exprOf,
  matchItem,
  scaleOf,
  type DrawingModel,
  type ModelItem,
} from './drawing';

const ME = '00000000-0000-4000-8000-000000000001';
const PARENT = '00000000-0000-4000-8000-000000000002';

const item = (no: string, extra: Partial<ModelItem> = {}): ModelItem => ({
  source_screen_id: ME,
  no,
  name: '항목 ' + no,
  kind: '표시',
  ...extra,
});

function sampleModel(over: Partial<DrawingModel> = {}): DrawingModel {
  return {
    head: {
      screen_record_id: ME,
      design_record_id: '00000000-0000-4000-8000-000000000009',
      no: 'SCR-0002',
      title: '요구 목록',
      ext_no: 'PG-REQ-01',
      page_kind: '목록',
      tabs: [],
    },
    areas: [
      { source_screen_id: ME, no: '1', name: '머리', layout: { place: '위' } },
      { source_screen_id: ME, no: '4', name: '목록', layout: { place: '본문', width: 8 } },
      { source_screen_id: ME, no: '7', name: '옆 패널', layout: null },
    ],
    items: [
      item('2', { name: '제목', parent: '1', ui_type: '화면 제목' }),
      item('3', { name: '새 요구', parent: '1', ui_type: '버튼', kind: '버튼' }),
      item('5', {
        name: '요구 표',
        parent: '4',
        ui_type: '표(그리드)',
        kind: '표',
        columns: '번호\n제목',
      }),
      item('6', { name: '분류 목차', parent: '4', ui_type: '체크박스', expr: '아이콘과 글자' }),
      item('8', { name: '유형 없음', parent: '7' }),
    ],
    basis: { design_version: 3, state: '초안' },
    ...over,
  };
}

describe('대응표 맞춤', () => {
  it('UI 유형마다 대응표의 짜임으로 맞추고, 대응표에 없는 짝 · 유형 없음은 그릴 수 없음으로', () => {
    const drawing = computeDrawing(sampleModel());
    const all = Object.values(drawing.places)
      .flat()
      .flatMap((a) => a.children)
      .flatMap((c) => ('item' in c ? [c.item] : []));
    const byNo = Object.fromEntries(all.map((d) => [d.item.no, d.match]));
    expect(byNo['3'].kind).not.toBe('cannot');
    expect(byNo['5'].kind).not.toBe('cannot');
    expect(byNo['6']).toMatchObject({ kind: 'cannot' });
    expect(byNo['6'].kind === 'cannot' && byNo['6'].reason).toContain(
      '대응표에 없는 짝: 체크박스 · 아이콘과 글자',
    );
    expect(byNo['8']).toMatchObject({ kind: 'cannot', reason: 'UI 유형이 적히지 않음' });
    expect(drawing.counts.items).toBe(5);
    expect(drawing.counts.cannot).toBe(2);
    expect(drawing.counts.styled + drawing.counts.skeleton).toBe(3);
    expect(drawing.skeleton.length).toBe(drawing.counts.skeleton);
    expect(drawing.cannot.map((c) => c.no)).toEqual(['6', '8']);
  });

  it('대응표의 모든 줄은 자기 유형 · 표현으로 찾아진다(놓인 곳이 빈 줄)', () => {
    for (const row of UI_MAP.rows.filter((r) => !r.place && !r.size && !r.contains)) {
      const match = matchItem(item('1', { ui_type: row.type, expr: row.expr }), '');
      expect(match.kind, `${row.type} · ${row.expr}`).toBe(row.styled ? 'styled' : 'skeleton');
    }
  });

  it('표현이 비면 UI 유형의 기본 표현을 쓴다', () => {
    expect(exprOf(item('1', { ui_type: '버튼' }))).toBe(UI_MAP.typeDefaults['버튼']);
    expect(exprOf(item('1', { ui_type: '입력 필드' }))).toBe('기본');
  });

  it('구성요소로 그리지 않는 유형은 까닭과 함께 그릴 수 없음', () => {
    for (const type of UI_MAP.notDrawn)
      expect(matchItem(item('1', { ui_type: type }), '').kind).toBe('cannot');
  });
});

describe('배치', () => {
  it('배치 줄이 없으면 화면 종류의 기본 — 자리 본문 · 영역 모양', () => {
    const drawing = computeDrawing(sampleModel());
    expect(drawing.places.위.map((a) => a.area.no)).toEqual(['1']);
    expect(drawing.places.본문.map((a) => [a.area.no, a.width])).toEqual([
      ['4', 8],
      ['7', 12],
    ]);
    expect(drawing.places.위[0].shape).toBe(UI_MAP.kinds['목록'].areas['위'].shape);
  });

  it('부모 화면의 줄은 번호를 세지 않고 그림에만 넣는다(탭 합침)', () => {
    const model = sampleModel();
    model.areas.push({
      source_screen_id: PARENT,
      no: '1',
      name: '부모 머리',
      layout: { place: '위' },
    });
    model.items.push({
      source_screen_id: PARENT,
      no: '2',
      name: '부모 제목',
      kind: '표시',
      parent: '1',
      ui_type: '화면 제목',
    });
    const drawing = computeDrawing(model);
    expect(drawing.places.위.map((a) => a.area.source_screen_id)).toEqual([PARENT, ME]);
    expect(drawing.counts.items).toBe(5);
  });

  it('빈 화면 — 영역 · 구성요소가 없으면 수가 모두 0', () => {
    const drawing = computeDrawing(sampleModel({ areas: [], items: [] }));
    expect(drawing.counts).toEqual({ items: 0, styled: 0, skeleton: 0, cannot: 0 });
    expect(drawing.places.본문).toEqual([]);
  });
});

describe('줄임과 대체 글', () => {
  it('놓일 폭 ÷ PC 폭을 백분율로, 키우지 않는다', () => {
    expect(scaleOf(PC_WIDTH)).toBe(100);
    expect(scaleOf(PC_WIDTH * 2)).toBe(100);
    expect(scaleOf(PC_WIDTH * 0.84)).toBe(84);
    expect(scaleOf(0)).toBe(100);
  });

  it('대체 글은 화면 · 폭 · 비율 · 수를 읽어 준다', () => {
    const model = sampleModel();
    expect(altText(model, computeDrawing(model), 84)).toBe(
      `화면 그림 — PG-REQ-01 요구 목록 · PC ${PC_WIDTH}px를 84%로 줄여 봄 · 구성요소 5(그린 것 ${
        computeDrawing(model).counts.styled
      } · 뼈대 ${computeDrawing(model).counts.skeleton} · 그릴 수 없음 2)`,
    );
  });
});
