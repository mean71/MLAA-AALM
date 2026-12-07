/**
 * 화면 그림 계산 — 화면 설계서의 영역 · 구성요소(그리기 모델)를 대응표(UI 유형 + 표현 → 부품과 짜임)로 맞춰
 * 자리 · 폭 · 영역 모양 · 짜임을 정하고, 그린 것 · 뼈대 · 그릴 수 없음을 센다. 저장하지 않는다 — 열 때마다 계산한다.
 */
import type { ScreenDrawingModel } from '../../../../shared/api/generated';
import { layoutTokens } from '../../../../shared/styles/generated/layout-tokens';
import mapText from '../../../../../design/ui-map.json?raw';

export type DrawingModel = ScreenDrawingModel;
export type ModelArea = DrawingModel['areas'][number];
export type ModelItem = DrawingModel['items'][number];

export type Place = '위' | '본문' | '옆' | '아래';
export const PLACES: readonly Place[] = ['위', '본문', '옆', '아래'];

export interface MapRow {
  type: string;
  expr: string;
  place: string;
  size: string;
  contains: string;
  component: string;
  styled: boolean;
  assembly: string;
  wide?: boolean;
}

interface AreaDefault {
  shape: string;
  layout: string;
  align: string;
}

export interface UiMap {
  version: string;
  expressions: readonly string[];
  shapes: readonly string[];
  typeDefaults: Record<string, string>;
  kinds: Record<string, { places: Record<string, string>; areas: Record<string, AreaDefault> }>;
  notDrawn: readonly string[];
  rows: readonly MapRow[];
}

/** 웹 빌드에 묶인 제품 기본 대응표 */
export const UI_MAP: UiMap = JSON.parse(mapText) as UiMap;

/** 토큰 판 — 그림은 앱의 토큰 변수로 그린다 */
export const TOKEN_VERSION = '3';

/** 그릴 폭 — PC는 본문 최대 폭(토큰) */
export const PC_WIDTH: number = layoutTokens.sizes['size.content.max'];

/** 구성요소 하나를 맞춘 결과 */
export type Match =
  | { kind: 'styled'; row: MapRow; expr: string }
  | { kind: 'skeleton'; row: MapRow; expr: string }
  | { kind: 'cannot'; expr: string; reason: string; fix: string };

export interface DrawnItem {
  item: ModelItem;
  match: Match;
  /** 지금 보는 화면의 구성요소인가(번호 원은 이것에만) */
  own: boolean;
}

export interface DrawnArea {
  area: ModelArea;
  place: Place;
  /** 12칸 가운데 몫 */
  width: number;
  shape: string;
  layout: string;
  align: string;
  own: boolean;
  /** 안에 든 것 — 구성요소와 안쪽 영역을 번호 차례로 */
  children: Array<{ item: DrawnItem } | { area: DrawnArea }>;
}

export interface CannotRow {
  no: string;
  name: string;
  reason: string;
  fix: string;
}

export interface Drawing {
  /** 자리마다 맨 위 영역 */
  places: Record<Place, DrawnArea[]>;
  /** 영역 밖(화면 바로 아래) 구성요소 */
  loose: DrawnItem[];
  counts: { items: number; styled: number; skeleton: number; cannot: number };
  /** 지금 보는 화면의 그릴 수 없는 구성요소 */
  cannot: CannotRow[];
  /** 지금 보는 화면의 뼈대로 그린 구성요소(대응표에 짝은 있으나 공용 스타일이 없음) */
  skeleton: CannotRow[];
  /** 화면 종류의 기본 배치를 쓴 종류 이름 */
  kindUsed: string;
}

/** 번호 차례 — 숫자는 수로, 글은 글로 */
export function byNo(a: { no: string }, b: { no: string }): number {
  const na = Number(a.no);
  const nb = Number(b.no);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return a.no.localeCompare(b.no, 'ko');
}

/** 구성요소의 표현 — 적힌 것, 없으면 UI 유형의 기본, 그것도 없으면 「기본」 */
export function exprOf(item: ModelItem, map: UiMap = UI_MAP): string {
  return item.expr || (item.ui_type ? map.typeDefaults[item.ui_type] : undefined) || '기본';
}

/**
 * 대응표에서 구성요소의 줄을 찾는다 — 찾는 차례: 유형 + 표현 + 크기 + 놓인 곳(영역 모양) + 안에 든 것이 모두 맞는 줄,
 * 놓인 곳을 비운 줄, 없으면 그릴 수 없음. 표시가 빈 줄은 공용 스타일이 없어 뼈대로 그린다.
 */
export function matchItem(item: ModelItem, shape: string, map: UiMap = UI_MAP): Match {
  const expr = exprOf(item, map);
  if (!item.ui_type) {
    return {
      kind: 'cannot',
      expr,
      reason: 'UI 유형이 적히지 않음',
      fix: '이 화면의 구성요소(UI 유형)',
    };
  }
  if (map.notDrawn.includes(item.ui_type)) {
    return {
      kind: 'cannot',
      expr,
      reason: `${item.ui_type}은 구성요소가 아니라 화면 종류로 그린다`,
      fix: '이 화면의 구성요소(UI 유형) · 화면 종류',
    };
  }
  const size = item.size === '보통' ? '' : (item.size ?? '');
  for (const place of [shape, '']) {
    const row = map.rows.find(
      (r) =>
        r.type === item.ui_type &&
        r.expr === expr &&
        r.place === place &&
        r.size === size &&
        !r.contains,
    );
    if (row) return { kind: row.styled ? 'styled' : 'skeleton', row, expr };
  }
  return {
    kind: 'cannot',
    expr,
    reason: `디자인 시스템의 대응표에 없는 짝: ${item.ui_type} · ${expr}`,
    fix: '이 화면의 구성요소(UI 유형 · 표현) · 디자인 시스템 › 컴포넌트(대응표)',
  };
}

/** 그릴 화면 종류 — 탭은 부모의 차림으로, 모르면 목록 */
export function kindOf(pageKind: string | undefined, map: UiMap = UI_MAP): string {
  if (pageKind && map.kinds[pageKind]) return pageKind;
  return '목록';
}

const PLACE_SET = new Set<string>(PLACES);

/** 영역 배치 — 배치 줄의 값, 없으면 화면 종류의 기본 */
function placed(
  area: ModelArea,
  kind: string,
  hasSide: boolean,
  map: UiMap,
): Omit<DrawnArea, 'children' | 'area' | 'own'> {
  const layout = area.layout ?? null;
  const place: Place =
    layout?.place && PLACE_SET.has(layout.place) ? (layout.place as Place) : '본문';
  const base = map.kinds[kind]?.areas[place] ?? { shape: '없음', layout: '쌓기', align: '왼쪽' };
  const fallbackWidth = place === '옆' ? 4 : place === '본문' && hasSide ? 8 : 12;
  const width = Math.min(12, Math.max(1, layout?.width ?? fallbackWidth));
  return {
    place,
    width,
    shape: layout?.shape || base.shape,
    layout: layout?.layout || base.layout,
    align: layout?.align || base.align,
  };
}

/** 그리기 모델 → 그림(자리 · 영역 · 맞춘 구성요소 · 수) */
export function computeDrawing(model: DrawingModel, map: UiMap = UI_MAP): Drawing {
  const current = model.head.screen_record_id;
  const kindUsed = kindOf(model.head.page_kind, map);
  const key = (source: string, no: string) => `${source}\u0000${no}`;
  const hasSide = model.areas.some((a) => a.layout?.place === '옆');
  const drawnAreas = new Map<string, DrawnArea>();
  for (const area of [...model.areas].sort(byNo)) {
    drawnAreas.set(key(area.source_screen_id, area.no), {
      area,
      own: area.source_screen_id === current,
      children: [],
      ...placed(area, kindUsed, hasSide, map),
    });
  }
  const places: Record<Place, DrawnArea[]> = { 위: [], 본문: [], 옆: [], 아래: [] };
  // 화면별 차례(부모 화면 먼저, 그다음 탭)를 지키며 영역을 자리 · 부모 영역에 단다
  const sources = [...new Set([...model.areas, ...model.items].map((x) => x.source_screen_id))];
  const sourceRank = (id: string) =>
    id === current && sources.length > 1 ? sources.length : sources.indexOf(id);
  const ordered = [...drawnAreas.values()].sort(
    (a, b) =>
      sourceRank(a.area.source_screen_id) - sourceRank(b.area.source_screen_id) ||
      byNo(a.area, b.area),
  );
  for (const drawn of ordered) {
    const parent = drawn.area.parent
      ? drawnAreas.get(key(drawn.area.source_screen_id, drawn.area.parent))
      : undefined;
    if (parent && parent !== drawn) parent.children.push({ area: drawn });
    else places[drawn.place].push(drawn);
  }
  const loose: DrawnItem[] = [];
  const counts = { items: 0, styled: 0, skeleton: 0, cannot: 0 };
  const cannot: CannotRow[] = [];
  const skeleton: CannotRow[] = [];
  for (const item of [...model.items].sort(byNo)) {
    const parent = item.parent
      ? drawnAreas.get(key(item.source_screen_id, item.parent))
      : undefined;
    const match = matchItem(item, parent?.shape ?? '', map);
    const own = item.source_screen_id === current;
    const drawn: DrawnItem = { item, match, own };
    if (parent) parent.children.push({ item: drawn });
    else loose.push(drawn);
    if (!own) continue;
    counts.items += 1;
    counts[match.kind] += 1;
    if (match.kind === 'cannot')
      cannot.push({ no: item.no, name: item.name, reason: match.reason, fix: match.fix });
    if (match.kind === 'skeleton')
      skeleton.push({
        no: item.no,
        name: item.name,
        reason: `${item.ui_type} · ${match.expr}의 공용 스타일이 아직 없어 뼈대로 그림`,
        fix: '디자인 시스템 › 컴포넌트(대응표)',
      });
  }
  const order = (x: { item: DrawnItem } | { area: DrawnArea }) =>
    'item' in x ? x.item.item.no : x.area.area.no;
  for (const area of drawnAreas.values())
    area.children.sort((a, b) => byNo({ no: order(a) }, { no: order(b) }));
  return { places, loose, counts, cannot, skeleton, kindUsed };
}

/** 놓일 자리의 폭에 맞춰 줄인 비율(1 넘게 키우지 않음) — 백분율 정수 */
export function scaleOf(available: number, native: number = PC_WIDTH): number {
  if (!(available > 0) || !(native > 0)) return 100;
  return Math.max(1, Math.min(100, Math.floor((available / native) * 100)));
}

/** 그림의 대체 글 — 읽어 주는 이름 */
export function altText(
  model: DrawingModel,
  drawing: Drawing,
  scale: number,
  width: number = PC_WIDTH,
): string {
  const name = [model.head.ext_no, model.head.title].filter(Boolean).join(' ');
  const { items, styled, skeleton, cannot } = drawing.counts;
  const seen = scale >= 100 ? '실제 크기' : `를 ${scale}%로 줄여 봄`;
  return `화면 그림 — ${name} · PC ${width}px${seen === '실제 크기' ? ' 실제 크기' : seen} · 구성요소 ${items}(그린 것 ${styled} · 뼈대 ${skeleton} · 그릴 수 없음 ${cannot})`;
}

/** 여러 줄 글(선택지 · 열 이름) → 목록 */
export function linesOfText(text: string | undefined): string[] {
  return (text ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}
