import type {
  MatrixColumnGroup,
  MatrixMark,
  MatrixRow,
} from '../../../shared/ui/matrix/matrix-grid';

export interface StateLine {
  'sts.name': string;
  'sts.start': boolean;
  'sts.end': boolean;
}

export interface TransitionLine {
  'stt.no'?: string;
  'stt.from': string;
  'stt.event': string;
  'stt.cond'?: string;
  'stt.to': string;
  'stt.perm'?: string;
}

/** 처음 들어오는 전이의 출발 — 상태가 아니라 시작점 */
export const ORIGIN = '(없음)';

/** 상세 설계의 탭 — 화면 설계 PG-DSN-40의 탭(구현 순서 · 규칙 · 결정 카드 · 공백은 뒤) */
export const DETAILED_TABS = [
  { id: 'overview', label: '현황' },
  { id: 'document', label: '문서' },
  { id: 'modules', label: '모듈 명세' },
  { id: 'programs', label: '프로그램 설계' },
  { id: 'sequences', label: '시퀀스' },
  { id: 'states', label: '상태 전이' },
] as const;
export type DetailedTab = (typeof DETAILED_TABS)[number]['id'];

export function detailedTab(value: string | null): DetailedTab {
  return DETAILED_TABS.some((tab) => tab.id === value) ? (value as DetailedTab) : 'overview';
}

/** 기록의 값 묶음 — 생성 타입은 종류마다 다른 값 묶음을 싣지 않아 여기서 꺼낸다 */
export function recordValues(record: unknown): Record<string, unknown> {
  const values = (record as { field_values?: unknown } | undefined)?.field_values;
  return values && typeof values === 'object' ? (values as Record<string, unknown>) : {};
}

/** 값 묶음에서 줄 배열 꺼내기 — 없으면 빈 목록 */
export function lines<T>(values: Record<string, unknown> | undefined, name: string): T[] {
  const found = values?.[name];
  return Array.isArray(found) ? (found as T[]) : [];
}

/** 빈 글은 「미정」(요구 0048 6-7과 같은 표시) */
export function orUnset(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '미정';
}

/**
 * 상태 × 사건 표 — 줄 = 상태(시작점 「(없음)」이 출발인 전이가 있으면 맨 위에), 열 = 사건(처음 나온 차례), 칸 = 그 상태에서 그 사건이 일어나면 가는
 * 상태. 같은 칸에 전이가 여럿이면 「·」로 잇는다. 빈 칸 = 그 상태에서 그 사건 없음.
 */
export function stateEventTable(
  states: readonly StateLine[],
  transitions: readonly TransitionLine[],
) {
  const events: string[] = [];
  for (const t of transitions) if (!events.includes(t['stt.event'])) events.push(t['stt.event']);
  const names = states.map((s) => s['sts.name']);
  const hasOrigin = transitions.some((t) => t['stt.from'] === ORIGIN);
  const rows: MatrixRow[] = [
    ...(hasOrigin ? [{ key: ORIGIN, header: '시작점', sub: ORIGIN }] : []),
    ...states.map((s) => ({
      key: s['sts.name'],
      header: s['sts.name'],
      badges: [s['sts.start'] ? '시작' : '', s['sts.end'] ? '끝' : ''].filter(Boolean),
    })),
  ];
  const groups: MatrixColumnGroup[] = [
    { label: '', columns: events.map((event) => ({ key: event, header: event })) },
  ];
  const mark = (
    row: MatrixRow,
    column: { key: string },
  ): Omit<MatrixMark, 'detail'> & { detailText?: string } => {
    const hits = transitions.filter(
      (t) => t['stt.from'] === row.key && t['stt.event'] === column.key,
    );
    if (!hits.length) return { symbol: '', text: '그 사건 없음', tone: 'empty' };
    const to = hits.map((t) => t['stt.to']).join(' · ');
    return {
      symbol: to,
      text: '→ ' + to,
      tone: 'positive',
      detailText: hits
        .map(
          (t, index) =>
            // 조건 · 권한이 비면 「미정」
            `${index ? '\n' : ''}→ ${t['stt.to']} · 조건 ${orUnset(t['stt.cond'])} · 필요한 권한 ${orUnset(t['stt.perm'])}`,
        )
        .join(''),
    };
  };
  return {
    rows,
    groups,
    mark,
    unknownStates: transitions.filter(
      (t) => t['stt.from'] !== ORIGIN && !names.includes(t['stt.from']),
    ).length,
  };
}
