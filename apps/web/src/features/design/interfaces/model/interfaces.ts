import type {
  InterfaceDetail,
  InterfaceField,
  InterfaceItem,
} from '../../../../shared/api/generated/types.gen';

/** 화면의 탭 — 제공(이 앱이 바깥에 내놓는 것) · 외부 연계 · 오류 코드 · 문서 */
export const TABS = ['provide', 'external', 'errors', 'document'] as const;
export type InterfaceTab = (typeof TABS)[number];

/** 제공 탭의 보기 — 연산(조회 정의) 목록 · HTTP 경로 */
export const VIEWS = ['ops', 'paths'] as const;
export type InterfaceView = (typeof VIEWS)[number];

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const PAIRS = ['있음', '없음'] as const;
export const SIZES = [25, 50, 100] as const;
export type PageSize = (typeof SIZES)[number];

export interface InterfaceListQuery {
  tab: InterfaceTab;
  view: InterfaceView;
  keyword: string;
  method: string;
  tag: string;
  pair: string;
  page: number;
  size: PageSize;
  /** 펼친 줄(기록 ID) — 한 번에 하나 */
  open: string;
  /** 휴지통 보기(HTTP 경로) */
  bin: boolean;
}

function oneOf<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return value !== null && (values as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** 고를 수 있는 값이면 그 값, 아니면 빈 글(거르지 않음) */
function known(values: readonly string[], value: string | null): string {
  return value !== null && values.includes(value) ? value : '';
}

/** 주소의 질의에서 조건을 읽는다 — 모르는 값은 기본값으로(새로 고침 · 뒤로 가기에 그대로) */
export function readQuery(search: URLSearchParams): InterfaceListQuery {
  const page = Number(search.get('page'));
  const size = Number(search.get('size'));
  return {
    tab: oneOf(TABS, search.get('tab'), 'provide'),
    view: oneOf(VIEWS, search.get('view'), 'paths'),
    keyword: search.get('q') ?? '',
    method: known(METHODS, search.get('method')),
    tag: search.get('tag') ?? '',
    pair: known(PAIRS, search.get('pair')),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    size: (SIZES as readonly number[]).includes(size) ? (size as PageSize) : 50,
    open: search.get('open') ?? '',
    bin: search.get('bin') === '1',
  };
}

/** 걸린 거르기 수(찾기 글자는 빼고) */
export function filterCount(query: InterfaceListQuery): number {
  return [query.method, query.tag, query.pair].filter(Boolean).length;
}

/** 한 쪽의 줄을 묶음(태그) 머리로 가른다 — 쪽 안에서만 묶는다(쪽을 건너 묶지 않는다) */
export function groupByTag(items: readonly InterfaceItem[]): Array<{
  tag: string;
  items: InterfaceItem[];
}> {
  const groups: Array<{ tag: string; items: InterfaceItem[] }> = [];
  for (const item of items) {
    const tag = item.tag ?? '';
    const last = groups[groups.length - 1];
    if (last && last.tag === tag) last.items.push(item);
    else groups.push({ tag, items: [item] });
  }
  return groups;
}

/** 칸을 요청(경로 · 질의 · 머리 · 요청 본문)과 응답(상태 코드마다)으로 가른다 */
export function splitFields(fields: readonly InterfaceField[]): {
  request: InterfaceField[];
  response: Array<{ status: string; fields: InterfaceField[] }>;
} {
  const request = fields.filter((field) => field.loc !== '응답 본문');
  const response: Array<{ status: string; fields: InterfaceField[] }> = [];
  for (const field of fields.filter((item) => item.loc === '응답 본문')) {
    const status = field.status ?? '';
    const group = response.find((item) => item.status === status);
    if (group) group.fields.push(field);
    else response.push({ status, fields: [field] });
  }
  return { request, response };
}

/** 원천 컬럼 또는 계산 규칙 — 둘 다 없으면 「원천 없음」(걸림) */
export function sourceText(field: InterfaceField): { text: string; missing: boolean } {
  if (field.source) return { text: field.source.title ?? field.source.no, missing: false };
  if (field.calc_rule) return { text: field.calc_rule, missing: false };
  return { text: '원천 없음', missing: true };
}

/** 보이는 상태의 톤 */
export function stateTone(state: string): 'neutral' | 'success' | 'warning' {
  return state === '승인' ? 'success' : state === '승인 뒤 고침' ? 'warning' : 'neutral';
}

/** 요약 칸(읽기) — 칸마다 비면 「미정」 */
export function readRows(detail: InterfaceDetail): Array<{ label: string; value: string }> {
  const or = (value: string | undefined, empty = '미정') => (value && value.trim() ? value : empty);
  return [
    { label: '이름', value: or(detail.title) },
    { label: '메서드 · 경로', value: detail.method + ' ' + detail.path },
    { label: '요약', value: or(detail.summary) },
    { label: '묶음(태그)', value: or(detail.tag) },
    {
      label: '소속 모듈',
      value: detail.module ? or(detail.module.title, detail.module.no) : '모듈 미정',
    },
    { label: '필요한 권한(행위)', value: or(detail.perm) },
    { label: '쪽 넘김 · 정렬 · 찾기 방식', value: or(detail.paging) },
    { label: '같은 요청을 다시 보냈을 때', value: or(detail.idem) },
  ];
}

/** 메서드 칩의 톤 — 색만이 아니라 글자(메서드 이름)로도 말한다 */
export function methodClass(method: string): string {
  switch (method) {
    case 'GET':
      return 'bg-tone-info-bg text-tone-info-fg';
    case 'POST':
      return 'bg-tone-success-bg text-tone-success-fg';
    case 'DELETE':
      return 'bg-tone-danger-bg text-tone-danger-fg';
    default:
      return 'bg-tone-warning-bg text-tone-warning-fg';
  }
}
